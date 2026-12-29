import type { EntityRef, SentencePart, Stories, World, YearState } from "@palimpsest/core";
import { describeEvent, EVENT_LABELS, leadOf, placeQualifier } from "@palimpsest/core";
import { useMemo, useState, type ReactNode } from "react";
import type { MapStyle } from "../../map/style.js";
import type { WorldIndex } from "../../worker/index-build.js";
import { useReader } from "../reader.js";
import { linkHandlers, Sentence, YearLink } from "../Sentence.js";
import {
  STATUS_LABEL,
  existsAt,
  keyFacts,
  nameLine,
  recordExists,
  titleOf,
  type Fact,
} from "./facts/index.js";
import { splitEvents, subjectEvents } from "./subject-events.js";
import { Charts } from "../charts/Charts.js";
import type { PlanControls } from "../plan/use-plan.js";
import { RadioRow } from "../RadioRow.js";
import { EVENT_FILTER_OF, EVENT_FILTERS, keeps, type EventFilter } from "./event-filters.js";
import { capitalise } from "../text.js";

/** What every kind of page is given. */
export interface PageProps {
  world: World;
  index: WorldIndex;
  /** What is unusual in the world, and the stories of its tour. */
  stories: Stories;
  /** Opens the tour at one of its stories, counted from 0. */
  onStory: (stop: number) => void;
  /** What shows settlements up close, and the one that is seen so now. */
  plan?: PlanControls;
  planOf?: number | null;
  /** The style of the map, which small plans take their water from. */
  style?: MapStyle;
  /** The state of the year the map shows. */
  state: YearState;
  entity: EntityRef;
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
    sentence = describeEvent(world, world.society.history.events.get(id)!);
    known.set(id, sentence);
  }
  return sentence;
}

/** The small link to the event behind a fact or an event: what a reader follows to learn why. */
function Why({ world, event, title }: { world: World; event: number; title: string }) {
  const reader = useReader();
  const e = world.society.history.events.get(event)!;
  return (
    <a
      className="page-link event-why"
      href={`#event-${event}`}
      title={title}
      aria-label={`Why: the ${EVENT_LABELS[e.type]} in Year ${e.year}`}
      {...linkHandlers(reader, { kind: "event", id: event })}
    >
      why?
    </a>
  );
}

function Facts({ world, facts }: { world: World; facts: readonly Fact[] }) {
  if (facts.length === 0) return null;
  return (
    <dl className="page-facts">
      {facts.map((f, i) => (
        <div key={i}>
          <dt>{f.label}</dt>
          <dd>
            <Sentence parts={f.value} />
            {f.why !== undefined && (
              <>
                {" "}
                <Why world={world} event={f.why} title="Why is it so?" />
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Events by year, each with its sentence and the way to its page. */
export function EventRows({
  world,
  ids,
  later,
}: {
  world: World;
  ids: readonly number[];
  later: boolean;
}) {
  return (
    <ol className={later ? "event-list later" : "event-list"}>
      {ids.map((id) => {
        const e = world.society.history.events.get(id)!;
        return (
          <li key={id}>
            <span className="event-year">
              <YearLink year={e.year} text={`Year ${e.year}`} />
            </span>{" "}
            <Sentence parts={sentenceOf(world, id)} />{" "}
            <Why world={world} event={id} title="Why did this happen?" />
          </li>
        );
      })}
    </ol>
  );
}

interface FrameProps extends PageProps {
  /** The heading over the events, or null for a page that lists none. */
  eventsTitle: string | null;
  /** A picture beside the title: a house's arms, or those of a realm's ruling house. */
  emblem?: ReactNode;
  /** What stands under the title, above all that the page says. */
  above?: ReactNode;
  children?: ReactNode;
}

/**
 * The page every kind shares: the title as it is called in the viewed year, for a place whose
 * name another shares what tells it apart ("In Grogrima"), the name line (the meaning of the
 * name) beside the kind's emblem, what it is and what is unusual about it (`leadOf`), the key facts
 * of that year, whatever the kind adds, and the subject's events, those after the year dimmed
 * under "Later".
 */
export function PageFrame({
  world,
  index,
  stories,
  state,
  entity,
  eventsTitle,
  emblem,
  above,
  children,
}: FrameProps) {
  const year = state.year;
  const facts = useMemo(() => keyFacts(world, index, entity, state), [world, index, entity, state]);
  const lead = useMemo(
    () =>
      recordExists(world, entity) && existsAt(world, entity, state.year)
        ? leadOf(world, stories.findings, entity, state)
        : null,
    [world, stories, entity, state],
  );
  const all = useMemo(
    () => (eventsTitle === null ? [] : subjectEvents(index, entity)),
    [index, entity, eventsTitle],
  );
  // The filters this page's events fall under; a filter none of them is under reads as "all".
  const events = world.society.history.events;
  const under = useMemo(
    () => new Set(all.map((id) => EVENT_FILTER_OF[events.type(id)])),
    [all, events],
  );
  const [chosen, setChosen] = useState<EventFilter>("all");
  const filter = chosen !== "all" && !under.has(chosen) ? "all" : chosen;
  const { past, later } = useMemo(
    () =>
      splitEvents(
        world,
        filter === "all" ? all : all.filter((id) => keeps(filter, events.type(id))),
        year,
      ),
    [world, all, events, filter, year],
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
          {where !== null && <p className="page-subtitle">{capitalise(where)}</p>}
          {line !== null && <p className="page-name-line">{line}</p>}
        </div>
        {emblem}
      </header>
      {above}
      {facts
        .filter((f) => f.label === STATUS_LABEL)
        .map((f, i) => (
          <p key={i} className="page-status">
            <Sentence parts={f.value} />
          </p>
        ))}
      {lead !== null && lead.what !== null && (
        <p className="page-lead">
          <Sentence parts={lead.what} />
        </p>
      )}
      {lead !== null && lead.unusual.length > 0 && (
        <ul className="page-unusual">
          {lead.unusual.map((parts, i) => (
            <li key={i}>
              <Sentence parts={parts} />
            </li>
          ))}
        </ul>
      )}
      <Facts world={world} facts={facts.filter((f) => f.label !== STATUS_LABEL)} />
      <Charts world={world} entity={entity} year={year} />
      {children}
      {eventsTitle !== null && past.length + later.length > 0 && (
        <section className="page-events">
          <h3>{eventsTitle}</h3>
          {under.size > 1 && (
            <RadioRow
              label="Show events"
              className="event-filters"
              options={EVENT_FILTERS.filter((f) => f.filter === "all" || under.has(f.filter)).map(
                (f) => ({ value: f.filter, label: f.label }),
              )}
              value={filter}
              onChange={setChosen}
            />
          )}
          {past.length > 0 && (
            <>
              {hiddenPast > 0 && (
                <button type="button" className="quiet-link" onClick={() => setAllPast(true)}>
                  Show {hiddenPast} earlier {hiddenPast === 1 ? "event" : "events"}
                </button>
              )}
              <EventRows world={world} ids={past.slice(hiddenPast)} later={false} />
            </>
          )}
          {later.length > 0 && (
            <>
              <h3 className="later-title">Later</h3>
              <EventRows world={world} ids={shownLater} later />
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
