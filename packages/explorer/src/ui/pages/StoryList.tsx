import {
  storyTitle,
  yearPart,
  type SentencePart,
  type Stories,
  type Story,
  type World,
} from "@palimpsest/core";
import { useId } from "react";
import { Sentence } from "../Sentence.js";
import { plural } from "../text.js";
import { yearsText } from "./facts/index.js";

interface Props {
  world: World;
  stories: Stories;
  year: number;
  /** Opens the tour at one of its stories, counted from 0. */
  onStory: (stop: number) => void;
}

/** The years of what a story is told for: " (Year 812 to 840)". */
function yearsOf({ findings: [lead] }: Story): SentencePart[] {
  const { from, to } = lead!;
  return [" (", ...(from < to ? yearsText(from, to, to) : [yearPart(to)]), ")"];
}

/** The stories of the tour that are over by the viewed year; picking one opens the tour there. */
export function StoryList({ world, stories: { tour }, year, onStory }: Props) {
  const id = useId();
  if (tour.length === 0) return null;
  const later = tour.filter((s) => s.to > year).length;
  return (
    <section className="page-stories" aria-labelledby={id}>
      <h3 id={id}>Its stories</h3>
      <ol className="event-list">
        {tour.map((story, stop) =>
          story.to > year ? null : (
            <li key={stop}>
              <button type="button" className="story-link" onClick={() => onStory(stop)}>
                {storyTitle(world, story)}
              </button>
              <span className="event-year">
                <Sentence parts={yearsOf(story)} />
              </span>
            </li>
          ),
        )}
      </ol>
      {later > 0 && (
        <p className="page-hint">
          {later === tour.length
            ? "None of them has happened yet."
            : `${plural(later, "more is", "more are")} still to come.`}
        </p>
      )}
    </section>
  );
}
