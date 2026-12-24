import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { downloadWorld } from "../saves/files.js";
import { NAME_LIMIT, cleanName, type KeptWorld } from "../saves/kept-world.js";
import { changeWorld, deleteWorld, listWorlds, onWorldsChange } from "../saves/store.js";
import { chosenText } from "./settings-text.js";
import { askToPersist } from "./use-save.js";

interface Props {
  onOpen: (world: KeptWorld) => void;
  onFile: (file: File) => void;
}

/** The worlds kept in this browser, the one opened last first, and a way to open one from a file. */
export function WorldList({ onOpen, onFile }: Props) {
  /** Null until the browser has answered: the list and Open a file then come at once. */
  const [worlds, setWorlds] = useState<KeptWorld[] | null>(null);
  /** Only one world asks at a time, so that an answer never lands on another. */
  const [asked, setAsked] = useState<{ id: string; asking: Asking } | null>(null);
  const [failed, setFailed] = useState(false);
  /** What was just done to a world, for those who cannot see the list change. */
  const [done, setDone] = useState("");
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    let shown = true;
    const read = (): void => {
      // A browser that keeps nothing has nothing to list.
      listWorlds().then(
        (kept) => {
          if (shown) setWorlds(kept);
        },
        () => {
          if (shown) setWorlds((before) => before ?? []);
        },
      );
    };
    read();
    const stop = onWorldsChange(read);
    return () => {
      shown = false;
      stop();
    };
  }, []);

  const run = useCallback((work: Promise<unknown>, then = ""): void => {
    setFailed(false);
    setDone("");
    work.then(
      () => setDone(then),
      (error: unknown) => {
        console.warn("Palimpsest: a kept world could not be changed or read", error);
        setFailed(true);
      },
    );
  }, []);

  if (worlds === null) return null;

  /** Deletes a world. The focus goes to a neighbour, or to Open a file when there is none. */
  const remove = (at: number): void => {
    const entries = section.current?.querySelectorAll("li");
    const beside = entries?.[at + 1] ?? entries?.[at - 1] ?? section.current;
    beside?.querySelector<HTMLElement>("button, input")?.focus();
    const { id, name } = worlds[at]!;
    run(deleteWorld(id), `${name} is deleted`);
  };

  return (
    <section className="worlds" ref={section}>
      <div className="worlds-head">
        {worlds.length > 0 && <h2 id="worlds-title">Your worlds</h2>}
        <label className="file-button">
          Open a file
          <input
            type="file"
            className="visually-hidden"
            // A phone may refuse every file of a kind it does not know, so there it can be any.
            {...(navigator.maxTouchPoints > 0 ? {} : { accept: ".palimpsest" })}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) onFile(file);
            }}
          />
        </label>
      </div>
      {worlds.length > 0 && (
        <>
          <p className="worlds-note">
            The last five you opened are kept in this browser, and every one you save. Browsers can
            clear such data, so download the worlds you care about.
          </p>
          <ul aria-labelledby="worlds-title">
            {worlds.map((world, at) => (
              <Entry
                key={world.id}
                world={world}
                asking={asked?.id === world.id ? asked.asking : null}
                onAsk={(asking) => setAsked({ id: world.id, asking })}
                onOpen={() => onOpen(world)}
                onDelete={() => remove(at)}
                run={run}
              />
            ))}
          </ul>
        </>
      )}
      <p className="visually-hidden" role="status">
        {done}
      </p>
      {failed && (
        <p className="error" role="alert">
          The browser could not do that. Reload the page and try again.
        </p>
      )}
    </section>
  );
}

/** What stands in the place of a world's buttons: the form for a new name, or the question before deleting. */
type Asking = "name" | "delete" | null;

interface EntryProps {
  world: KeptWorld;
  asking: Asking;
  onAsk: (asking: Asking) => void;
  onOpen: () => void;
  onDelete: () => void;
  /** Waits for `work`, then says `then`. */
  run: (work: Promise<unknown>, then?: string) => void;
}

function Entry({ world, asking, onAsk, onOpen, onDelete, run }: EntryProps) {
  const buttons = useRef<HTMLDivElement>(null);
  const { id, name, seed, size, years, chosen, version, saved, picture } = world;

  const focus = (button: "open" | "name" | "delete"): void =>
    buttons.current?.querySelector<HTMLElement>(`.world-${button}`)?.focus();
  /** Puts the buttons back, with the focus on the one that was pressed. */
  const close = (): void => {
    const pressed = asking;
    flushSync(() => onAsk(null));
    if (pressed !== null) focus(pressed);
  };
  const rename = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const typed = cleanName(String(new FormData(event.currentTarget).get("name")));
    if (typed !== "") {
      const work = changeWorld(id, { name: typed, saved: true }).then(askToPersist);
      run(work, `${name} is now called ${typed}`);
    }
    close();
  };
  const save = (): void => {
    // The button goes once the world is saved.
    focus("open");
    run(changeWorld(id, { saved: true }).then(askToPersist), `${name} is saved`);
  };
  /** The text of a button and what a screen reader calls it: every world has the same ones. */
  const label = (text: string) => ({ "aria-label": `${text}: ${name}`, children: text });

  return (
    <li
      className="world"
      onKeyDown={(e) => {
        if (e.key === "Escape" && asking !== null) close();
        // A key held down on Delete would also answer the question.
        if (e.key === "Enter" && e.repeat) e.preventDefault();
      }}
    >
      {picture === null ? (
        <span className="world-picture" />
      ) : (
        <img className="world-picture" src={picture} alt="" onClick={onOpen} />
      )}
      <div>
        <h3>{name}</h3>
        <p className="world-facts">
          seed "{seed}" · {size} · {years.toLocaleString("en-US")} years
          {chosenText(chosen).map((said) => ` · ${said}`)} · v{version}
          {saved && " · saved"}
        </p>
      </div>
      {asking === "name" && (
        <form className="world-buttons" onSubmit={rename}>
          <input
            type="text"
            name="name"
            aria-label={`New name for ${name}`}
            defaultValue={name}
            maxLength={NAME_LIMIT}
            autoComplete="off"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="submit">Rename</button>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </form>
      )}
      {asking === "delete" && (
        <div className="world-buttons">
          <button type="button" autoFocus onClick={onDelete} {...label("Delete for good")} />
          <button type="button" onClick={close}>
            Cancel
          </button>
        </div>
      )}
      {asking === null && (
        <div className="world-buttons" ref={buttons}>
          <button type="button" className="world-open" onClick={onOpen} {...label("Open")} />
          {!saved && <button type="button" onClick={save} {...label("Save")} />}
          <button
            type="button"
            className="world-name"
            onClick={() => onAsk("name")}
            {...label("Rename")}
          />
          <button type="button" onClick={() => run(downloadWorld(world))} {...label("Download")} />
          <button
            type="button"
            className="world-delete"
            onClick={() => onAsk("delete")}
            {...label("Delete")}
          />
        </div>
      )}
    </li>
  );
}
