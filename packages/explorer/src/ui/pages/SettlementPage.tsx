import { familyLine, tellLegends, yearPart, type Details, type World } from "@palimpsest/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { FIRST_STYLE, type MapStyle } from "../../map/style.js";
import { pictureCamera } from "../../plan/camera.js";
import type { PlanControls } from "../plan/use-plan.js";
import { Sentence } from "../Sentence.js";
import { libraryOf } from "./facts/book.js";
import { link } from "./facts/index.js";
import { PageFrame, type PageProps } from "./PageFrame.js";

/** How long a page is open before its plan is made, and a year shown before it is drawn, ms. */
const RESTS = { page: 150, year: 100 };
const NO_PLAN = "The plan could not be drawn";
/** The families, legends and books that a page shows at first. */
const SHOWN = { families: 5, legends: 3, books: 5 };

/** The plan, families and legends of the settlement: null until they are made, or if they fail. */
function useDetails(plan: PlanControls | undefined, settlement: number) {
  const [details, setDetails] = useState<Details | null>(null);
  const [hasFailed, setFailed] = useState(false);
  useEffect(() => {
    if (plan === undefined) return;
    let isGone = false;
    // It takes a moment to start and to get its copy of the world.
    const worker = plan.worker();
    // A reader who only follows a link further does not wait for a city to be drawn up.
    const soon = setTimeout(() => {
      worker.open(settlement).then(
        (made) => {
          if (!isGone) setDetails(made);
        },
        (error: unknown) => {
          console.warn("Palimpsest: no plan", error);
          setFailed(true);
        },
      );
    }, RESTS.page);
    return () => {
      isGone = true;
      clearTimeout(soon);
    };
  }, [plan, settlement]);
  return { details, hasFailed };
}

/** The whole place in the viewed year, small: a click opens its plan. */
function SmallPlan({
  settlement,
  details,
  hasFailed,
  year,
  plan,
  style,
}: {
  settlement: number;
  details: Details | null;
  hasFailed: boolean;
  year: number;
  plan: PlanControls;
  style: MapStyle;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const isDrawn = useRef(false);
  const [words, setWords] = useState<string | null>("Drawing the plan");
  useEffect(() => {
    if (details === null) return;
    let isPast = false;
    const soon = setTimeout(
      () => {
        const at = canvas.current!;
        const { width, height } = at.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const vp = { widthCss: width, heightCss: height, dpr };
        const { centerX: x, centerY: y, scale } = pictureCamera(details.plan, year, vp);
        plan
          .worker()
          .draw(settlement, { year, x, y, scale, width, height, dpr, style })
          .then(
            (drawn) => {
              if (!isPast) {
                at.width = drawn.width;
                at.height = drawn.height;
                at.getContext("2d")?.drawImage(drawn, 0, 0);
              }
              if ("close" in drawn) drawn.close();
              isDrawn.current = true;
              setWords(null);
            },
            (error: unknown) => {
              console.warn("Palimpsest: no small plan", error);
              if (!isDrawn.current) setWords(NO_PLAN);
            },
          );
      },
      isDrawn.current ? RESTS.year : 0,
    );
    return () => {
      isPast = true;
      clearTimeout(soon);
    };
  }, [settlement, details, year, plan, style]);
  return (
    <button type="button" className="plan-link" onClick={() => plan.open(settlement)}>
      <canvas ref={canvas} aria-hidden="true" />
      {(words ?? hasFailed) && (
        <span className="plan-wait" aria-hidden="true">
          {hasFailed ? NO_PLAN : words}
        </span>
      )}
      <span className="plan-ask">See it up close</span>
    </button>
  );
}

/** The first `few` of a list, and a button for the rest. */
function useFew<T>(all: readonly T[], few: number, name: string) {
  const [isWhole, setWhole] = useState(false);
  const rest = isWhole ? 0 : all.length - few;
  const more =
    rest <= 0 ? null : (
      <button type="button" className="quiet-link" onClick={() => setWhole(true)}>
        Show {rest} more {rest === 1 ? name.replace(/ies$/, "y").replace(/s$/, "") : name}
      </button>
    );
  return { shown: isWhole ? all : all.slice(0, few), more };
}

/** Who lives here, and what they are known for. */
function Families({ world, details, year }: { world: World; details: Details; year: number }) {
  const { plan, families } = details;
  const known = families.filter((f) => f.from <= year);
  const { shown, more } = useFew(known, SHOWN.families, "families");
  if (known.length === 0) return null;
  return (
    <section className="page-part">
      <h3>Families</h3>
      <ul className="family-list">
        {shown.map((f) => (
          <li key={`${f.lot} ${f.from}`}>
            <b>{f.name}</b> <Sentence parts={familyLine(world, plan, f, year)} />
          </li>
        ))}
      </ul>
      {more}
    </section>
  );
}

/** What is told here, each legend with what really happened. */
function Legends({ world, details, year }: { world: World; details: Details; year: number }) {
  const told = useMemo(
    () => tellLegends(world, details.plan, details.families, details.legends),
    [world, details],
  );
  const known = told.filter((t) => t.year <= year);
  const { shown, more } = useFew(known, SHOWN.legends, "legends");
  if (known.length === 0) return null;
  return (
    <section className="page-part">
      <h3>Legends</h3>
      {shown.map((t, i) => (
        <article className="legend" key={i}>
          <p className="legend-by">
            <Sentence parts={t.by} />
          </p>
          <blockquote>
            <Sentence parts={t.tale} />
          </blockquote>
          <p className="legend-truth">
            <b>What happened in</b> <Sentence parts={t.record} /> <Sentence parts={t.changed} />
          </p>
        </article>
      ))}
      {more}
    </section>
  );
}

/** The books that lie here, the newest first. */
function Library({ world, settlement, year }: { world: World; settlement: number; year: number }) {
  const books = useMemo(() => libraryOf(world, settlement, year), [world, settlement, year]);
  const { shown, more } = useFew(books, SHOWN.books, "books");
  if (books.length === 0) return null;
  return (
    <section className="page-part">
      <h3>Library</h3>
      <ul className="family-list">
        {shown.map((b) => (
          <li key={b.id}>
            <Sentence
              parts={[
                link(world, "book", b.id, year),
                ", by ",
                link(world, "character", b.author, year),
                ", ",
                yearPart(b.year, `Year ${b.year}`),
              ]}
            />
          </li>
        ))}
      </ul>
      {more}
    </section>
  );
}

/**
 * The page of a settlement: its plan, small, then its facts at the viewed year and its people over
 * time, its families, its legends beside the truth, its library, and its history.
 */
export function SettlementPage(props: PageProps) {
  const { world, entity, state, plan, planOf, style = FIRST_STYLE } = props;
  const { year } = state;
  const settlement = entity.id;
  const { details, hasFailed } = useDetails(plan, settlement);
  return (
    <PageFrame
      {...props}
      eventsTitle="History"
      above={
        plan !== undefined &&
        planOf !== settlement && (
          <SmallPlan {...{ settlement, details, hasFailed, year, plan, style }} />
        )
      }
    >
      {details !== null && (
        <>
          <Families {...{ world, details, year }} />
          <Legends {...{ world, details, year }} />
        </>
      )}
      <Library {...{ world, settlement, year }} />
    </PageFrame>
  );
}
