import type { EntityRef, SentencePart, World, YearState } from "@palimpsest/core";
import { describeEvent, placeQualifier } from "@palimpsest/core";
import { useMemo, useState, type ReactNode } from "react";
import type { WorldIndex } from "../../worker/index-build.js";
import { Sentence } from "../Sentence.js";
import {
  STATUS_LABEL,
  keyFacts,
  nameLine,
  splitEvents,
  subjectEvents,
  titleOf,
  type Fact,
} from "./facts.js";

/** What every kind of page is given. */
export interface PageProps {
  world: World;
  index: WorldIndex;
  /** The state of the year the map shows. */
  state: YearState;
  entity: EntityRef;
  onOpen: (ref: EntityRef) => void;
}

/** The events of the past a page shows at first (the latest), and of the "Later" list. */
const PAST_SHOWN = 12;
const LATER_SHOWN = 5;

/** An event's sentence never depends on the year, so each is told once per world. */
const sentences = new WeakMap<World, Map<number, SentencePart[]>>();
function sentenceOf(world: World, id: number): SentencePart[] {
  let known = sentences.get(world);
  if (known === undefined) sentences.set(world, (known = new Map()));
  let sentence = known.get(id);
  if (sentence === undefined) {
    sentence = describeEvent(world, world.society.history.events[id]!);
    known.set(id, sentence);
  }
  return sentence;
}

function Facts({ facts, onOpen }: { facts: readonly Fact[]; onOpen: PageProps["onOpen"] }) {
  const status = facts.filter((f) => f.label === STATUS_LABEL);
  const rest = facts.filter((f) => f.label !== STATUS_LABEL);
  return (
    <>
      {status.map((f, i) => (
        <p key={i} className="page-status">
          <Sentence parts={f.value} onOpen={onOpen} />
        </p>
      ))}
      {rest.length > 0 && (
        <dl className="page-facts">
          {rest.map((f, i) => (
            <div key={i}>
              <dt>{f.label}</dt>
              <dd>
                <Sentence parts={f.value} onOpen={onOpen} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

function EventRows({
  world,
  ids,
  later,
  onOpen,
}: {
  world: World;
  ids: readonly number[];
  later: boolean;
  onOpen: PageProps["onOpen"];
}) {
  return (
    <ol className={later ? "event-list later" : "event-list"}>
      {ids.map((id) => (
        <li key={id}>
          <a
            className="page-link event-year"
            href={`#event-${id}`}
            title="Why did this happen?"
            onClick={(e) => {
              e.preventDefault();
              onOpen({ kind: "event", id });
            }}
          >
            Year {world.society.history.events[id]!.year}
          </a>{" "}
          <Sentence parts={sentenceOf(world, id)} onOpen={onOpen} />
        </li>
      ))}
    </ol>
  );
}

interface FrameProps extends PageProps {
  /** The heading over the events, or null for a page that lists none. */
  eventsTitle: string | null;
  /** A picture beside the title: a house's arms, or those of a realm's ruling house. */
  emblem?: ReactNode;
  children?: ReactNode;
}

/**
 * The page every kind shares: the title as it is called in the viewed year, for a place whose
 * name another shares what tells it apart ("In Grogrima"), the name line (the meaning of the
 * name) beside the kind's emblem, the key facts of that year, whatever the kind adds, and the subject's
 * events, those after the year dimmed under "Later".
 */
export function PageFrame({
  world,
  index,
  state,
  entity,
  onOpen,
  eventsTitle,
  emblem,
  children,
}: FrameProps) {
  const year = state.year;
  const facts = useMemo(() => keyFacts(world, index, entity, state), [world, index, entity, state]);
  const { past, later } = useMemo(
    () => splitEvents(world, eventsTitle === null ? [] : subjectEvents(index, entity), year),
    [world, index, entity, year, eventsTitle],
  );
  const [allPast, setAllPast] = useState(false);
  const [allLater, setAllLater] = useState(false);
  const line = nameLine(world, entity, year);
  // A place whose name another shares says which one it is.
  const where = placeQualifier(world, entity, year);
  const hiddenPast = allPast ? 0 : Math.max(0, past.length - PAST_SHOWN);
  const shownLater = allLater ? later : later.slice(0, LATER_SHOWN);
  return (
    <article className="page">
      <header className="page-head">
        <div className="page-head-text">
          <h2 className="page-title" tabIndex={-1}>
            {titleOf(world, entity, year)}
          </h2>
          {where !== null && (
            <p className="page-subtitle">{where.charAt(0).toUpperCase() + where.slice(1)}</p>
          )}
          {line !== null && <p className="page-name-line">{line}</p>}
        </div>
        {emblem}
      </header>
      <Facts facts={facts} onOpen={onOpen} />
      {children}
      {eventsTitle !== null && past.length + later.length > 0 && (
        <section className="page-events">
          <h3>{eventsTitle}</h3>
          {past.length > 0 && (
            <>
              {hiddenPast > 0 && (
                <button type="button" className="quiet-link" onClick={() => setAllPast(true)}>
                  Show {hiddenPast} earlier {hiddenPast === 1 ? "event" : "events"}
                </button>
              )}
              <EventRows world={world} ids={past.slice(hiddenPast)} later={false} onOpen={onOpen} />
            </>
          )}
          {later.length > 0 && (
            <>
              <h3 className="later-title">Later</h3>
              <EventRows world={world} ids={shownLater} later onOpen={onOpen} />
              {shownLater.length < later.length && (
                <button type="button" className="quiet-link" onClick={() => setAllLater(true)}>
                  Show {later.length - shownLater.length} more
                </button>
              )}
            </>
          )}
        </section>
      )}
    </article>
  );
}
