import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { downloadWorld } from "../saves/files.js";
import { NAME_LIMIT, cleanName, type KeptWorld } from "../saves/kept-world.js";
import { changeWorld, deleteWorld, listWorlds, onWorldsChange } from "../saves/store.js";
import { askToPersist } from "./use-save.js";

interface Props {
  onOpen: (world: KeptWorld) => void;
  onFile: (file: File) => void;
}

/** The worlds kept in this browser, the one opened last first, and a way to open one from a file. */
export function WorldList({ onOpen, onFile }: Props) {
  const [worlds, setWorlds] = useState<KeptWorld[]>([]);
  const [failed, setFailed] = useState(false);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    let shown = true;
    const read = (): void => {
      // A browser that keeps nothing has nothing to list.
      listWorlds().then(
        (kept) => {
          if (shown) setWorlds(kept);
        },
        () => {},
      );
    };
    read();
    const stop = onWorldsChange(read);
    return () => {
      shown = false;
      stop();
    };
  }, []);

  const run = useCallback((work: Promise<unknown>): void => {
    setFailed(false);
    work.catch((error: unknown) => {
      console.warn("Palimpsest: a kept world could not be changed or read", error);
      setFailed(true);
    });
  }, []);

  /** Deletes a world. The focus goes to a neighbour, or to Open a file when there is none. */
  const remove = (at: number): void => {
    const entries = section.current?.querySelectorAll("li");
    const beside = entries?.[at + 1] ?? entries?.[at - 1] ?? section.current;
    beside?.querySelector<HTMLElement>("button, input")?.focus();
    run(deleteWorld(worlds[at]!.id));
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
            The last five you opened are kept in this browser, and every one you save.
          </p>
          <ul aria-labelledby="worlds-title">
            {worlds.map((world, at) => (
              <Entry
                key={world.id}
                world={world}
                onOpen={() => onOpen(world)}
                onDelete={() => remove(at)}
                run={run}
              />
            ))}
          </ul>
        </>
      )}
      {failed && (
        <p className="error" role="alert">
          The browser could not do that. Reload the page and try again.
        </p>
      )}
    </section>
  );
}

interface EntryProps {
  world: KeptWorld;
  onOpen: () => void;
  onDelete: () => void;
  run: (work: Promise<unknown>) => void;
}

function Entry({ world, onOpen, onDelete, run }: EntryProps) {
  /** What stands in the buttons' place: the form for a new name, or the question before deleting. */
  const [asking, setAsking] = useState<"name" | "delete" | null>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const { id, name, seed, size, years, version, saved, picture } = world;

  const focus = (button: "open" | "name" | "delete"): void =>
    buttons.current?.querySelector<HTMLElement>(`.world-${button}`)?.focus();
  /** Puts the buttons back, with the focus on the one that was pressed. */
  const close = (): void => {
    const pressed = asking;
    flushSync(() => setAsking(null));
    if (pressed !== null) focus(pressed);
  };
  const rename = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const typed = cleanName(String(new FormData(event.currentTarget).get("name")));
    if (typed !== "") run(changeWorld(id, { name: typed, saved: true }).then(askToPersist));
    close();
  };
  const save = (): void => {
    // The button goes once the world is saved.
    focus("open");
    run(changeWorld(id, { saved: true }).then(askToPersist));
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
          seed "{seed}" · {size} · {years.toLocaleString("en-US")} years · v{version}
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
            onClick={() => setAsking("name")}
            {...label("Rename")}
          />
          <button type="button" onClick={() => run(downloadWorld(world))} {...label("Download")} />
          <button
            type="button"
            className="world-delete"
            onClick={() => setAsking("delete")}
            {...label("Delete")}
          />
        </div>
      )}
    </li>
  );
}
