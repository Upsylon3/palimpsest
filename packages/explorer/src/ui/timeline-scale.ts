/** The width of the timeline's thumb, CSS px: what belongs to a year sits where its middle would. */
export const THUMB_PX = 16;
/** How far apart two marks stand at least, CSS px: nearer ones are one. A number of three digits fits. */
export const MARKS_APART = 26;
/** The same where a finger has to hit them. */
export const MARKS_APART_TOUCH = 40;
/** The room a figure under the scale needs, CSS px. */
const FIGURE_ROOM = 60;

/** An event marked on the timeline. */
export interface TimelineMark {
  year: number;
  event: number;
}

/** Marks that would touch, as one. */
export interface MarkGroup {
  marks: readonly TimelineMark[];
  /** Where it stands, CSS px from the start of the range: the middle of its marks. */
  x: number;
}

/** Where a year is on a range `width` CSS px wide that runs from 0 to `years`. */
export const xOfYear = (year: number, years: number, width: number): number =>
  THUMB_PX / 2 + (years > 0 ? year / years : 0) * (width - THUMB_PX);

/**
 * `marks` (by year) on a range `width` CSS px wide, those that would stand less than `apart` from
 * each other taken together, the nearest first, until all have room.
 */
export function groupMarks(
  marks: readonly TimelineMark[],
  years: number,
  width: number,
  apart: number,
): MarkGroup[] {
  // The marks of a year are one from the start: a world has thousands of events and few years.
  const groups: { from: number; to: number; x: number }[] = [];
  marks.forEach(({ year }, i) => {
    const last = groups[groups.length - 1];
    if (last !== undefined && marks[i - 1]!.year === year) last.to = i + 1;
    else groups.push({ from: i, to: i + 1, x: xOfYear(year, years, width) });
  });
  for (;;) {
    let nearest = 0;
    let gap = apart;
    for (let i = 1; i < groups.length; i++) {
      const between = groups[i]!.x - groups[i - 1]!.x;
      if (between >= gap) continue;
      nearest = i;
      gap = between;
    }
    if (nearest === 0) break;
    const [a, b] = [groups[nearest - 1]!, groups[nearest]!];
    const [many, more] = [a.to - a.from, b.to - b.from];
    a.x = (a.x * many + b.x * more) / (many + more);
    a.to = b.to;
    groups.splice(nearest, 1);
  }
  return groups.map(({ from, to, x }) => ({ marks: marks.slice(from, to), x }));
}

/** The years that have their figure under the scale: every century, or every fifth or tenth. */
export function figuresOf(years: number, width: number): number[] {
  const px = (width - THUMB_PX) / years;
  const every = [100, 500].find((step) => step * px >= FIGURE_ROOM) ?? 1000;
  return Array.from({ length: Math.floor(years / every) + 1 }, (_, i) => i * every);
}
