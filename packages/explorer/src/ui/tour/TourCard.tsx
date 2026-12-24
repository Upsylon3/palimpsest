import { houseName, rarityLine, storyTitle, tellStory, type World } from "@palimpsest/core";
import { Fragment, memo, useEffect, useMemo, useRef } from "react";
import { canvasInView } from "../canvas-in-view.js";
import { lessMotion } from "../../map/motion.js";
import { LineChart } from "../charts/LineChart.js";
import { seriesOf } from "../charts/series.js";
import { ArmsFigure } from "../heraldry/ArmsFigure.js";
import { useReader } from "../reader.js";
import { Sentence } from "../Sentence.js";
import { houseOfStory, isCharted } from "./tour-view.js";
import type { TourControls, TourStop } from "./use-tour.js";

interface Props {
  world: World;
  at: TourStop;
  year: number;
  tour: TourControls;
}

/** Whether the focus is nowhere: nobody is typing or on a button. */
const unfocused = (): boolean =>
  document.activeElement === null || document.activeElement === document.body;

/**
 * The card of the tour: the story the map is showing, with arms or a chart where they help, how
 * rare it is, and the buttons that move on. It sits on the left above the timeline
 * (`.tour-card`), so a page opened from its links fits beside it. Escape skips the tour, unless
 * something open (a page, the search) uses the key first.
 */
/** Memoised: the map screen renders at every step of a flight, the card only when it changes. */
export const TourCard = memo(function TourCard({ world, at, year, tour }: Props) {
  const reader = useReader();
  const { story, stop, stops } = at;
  const title = useRef<HTMLHeadingElement>(null);
  // The card takes the focus when it opens by itself, but not from someone using it. When it
  // closes, its buttons are gone and the map gets the focus they had.
  useEffect(() => {
    if (unfocused()) title.current?.focus({ preventScroll: true });
    return () => {
      if (unfocused()) canvasInView()?.focus();
    };
  }, []);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") tour.skip();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tour]);
  // Each story starts at its top.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [stop]);

  const { name, sentences, rarity } = useMemo(
    () => ({
      name: storyTitle(world, story),
      sentences: tellStory(world, story),
      rarity: rarityLine(story),
    }),
    [world, story],
  );
  const house = houseOfStory(world, story);
  const arms = world.society.history.dynasties[house]?.arms;
  const series = isCharted(story) ? seriesOf(world, story.subject)[0] : undefined;
  return (
    <section className="tour-card" aria-label="Stories of this world">
      <p className="tour-count" role="status">
        Story {stop + 1} of {stops}
        <span className="visually-hidden">: {name}</span>
      </p>
      <div className="page-head">
        <h2 ref={title} className="tour-title" tabIndex={-1}>
          {name}
        </h2>
        {arms !== undefined && <ArmsFigure arms={arms} of={houseName(world, house)} />}
      </div>
      <div className="tour-body" ref={body}>
        <p>
          {sentences.map((parts, i) => (
            <Fragment key={i}>
              {i > 0 && " "}
              <Sentence parts={parts} />
            </Fragment>
          ))}
        </p>
        {series !== undefined && <LineChart series={series} year={year} onYear={reader.goToYear} />}
        <p className="tour-rarity">{rarity}</p>
      </div>
      <div className="tour-buttons">
        <button type="button" aria-disabled={stop === 0} onClick={tour.back}>
          Back
        </button>
        <button type="button" className="tour-next" onClick={tour.next}>
          {stop === stops - 1 ? "Finish" : "Next"}
        </button>
        <button type="button" onClick={tour.again}>
          {lessMotion() ? "Play the years" : "Play again"}
        </button>
        <button type="button" className="tour-skip" onClick={tour.skip}>
          Skip
        </button>
      </div>
    </section>
  );
});
