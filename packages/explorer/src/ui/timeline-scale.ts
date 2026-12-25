/** The width of the timeline's thumb, CSS px: what belongs to a year sits where its middle would. */
export const THUMB_PX = 16;
/** How far apart two marks stand at least, CSS px: nearer ones are one. */
export const MARKS_APART = 20;
/** The same where a finger has to hit them. */
export const MARKS_APART_TOUCH = 40;
/** The room a figure under the scale needs, CSS px. */
const FIGURE_ROOM = 60;

export interface TimelineMark {
  year: number;
  event: number;
  /** What happened, in a sentence. */
  text: string;
}

/** Marks that would touch, as one. */
export interface MarkGroup {
  marks: readonly TimelineMark[];
  /** Its middle, CSS px from the start of the range. */
  x: number;
}

/** Where a year is on a range `width` CSS px wide that runs from 0 to `years`. */
export const xOfYear = (year: number, years: number, width: number): number =>
  THUMB_PX / 2 + (years > 0 ? year / years : 0) * (width - THUMB_PX);

/**
 * `marks` (by year) on a range `width` CSS px wide, those that would stand less than `apart` from
 * each other taken together, the nearest first, until all have room. A group stands in the middle
 * of its marks.
 */
export function groupMarks(
  marks: readonly TimelineMark[],
  years: number,
  width: number,
  apart: number,
): MarkGroup[] {
  const groups: MarkGroup[] = marks.map((m) => ({ marks: [m], x: xOfYear(m.year, years, width) }));
  for (;;) {
    let nearest = 0;
    let gap = apart;
    for (let i = 1; i < groups.length; i++) {
      const between = groups[i]!.x - groups[i - 1]!.x;
      if (between >= gap) continue;
      nearest = i;
      gap = between;
    }
    if (nearest === 0) return groups;
    const [a, b] = [groups[nearest - 1]!, groups[nearest]!];
    const all = [...a.marks, ...b.marks];
    const x = (a.x * a.marks.length + b.x * b.marks.length) / all.length;
    groups.splice(nearest - 1, 2, { marks: all, x });
  }
}

/** The years that have their figure under the scale: every century, or every fifth or tenth. */
export function figuresOf(years: number, width: number): number[] {
  const px = (width - THUMB_PX) / years;
  const every = [100, 500].find((step) => step * px >= FIGURE_ROOM) ?? 1000;
  return Array.from({ length: Math.floor(years / every) + 1 }, (_, i) => i * every);
}
