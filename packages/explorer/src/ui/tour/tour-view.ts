import type { Story, StoryFamily, World } from "@palimpsest/core";
import type { Bounds } from "../../map/camera.js";
import type { OverlayScene } from "../../map/overlay/overlay-scene.js";
import type { MapViewKind } from "../../map/overlay/views.js";

/** The view that shows what a story is about; the political one for every other family. */
const VIEW_OF: Partial<Record<StoryFamily, MapViewKind>> = {
  faiths: "faith",
  "lost-faiths": "faith",
  "holy-places": "faith",
  peoples: "peoples",
  "lost-peoples": "peoples",
  stateless: "peoples",
  trade: "trade",
  roads: "trade",
  crafts: "trade",
  secrets: "trade",
  riches: "trade",
  markets: "trade",
  prizes: "trade",
  water: "trade",
  asks: "faith",
  plague: "population",
  hunger: "population",
};

/** What a story is told for: its first finding's family. */
const familyOf = (story: Story): StoryFamily | undefined => story.findings[0]?.family;

export function viewOfStory(story: Story): MapViewKind {
  return VIEW_OF[familyOf(story)!] ?? "political";
}

/** The part of the map a story is about, km: the box round its provinces; null for the whole map. */
export function boundsOfStory(
  scene: Pick<OverlayScene, "chainBounds" | "chainsOfProvince">,
  story: Story,
): Bounds | null {
  const { start, items } = scene.chainsOfProvince;
  const box = scene.chainBounds;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of story.provinces) {
    for (let i = start[p]!; i < start[p + 1]!; i++) {
      const c = 4 * items[i]!;
      x0 = Math.min(x0, box[c]!);
      y0 = Math.min(y0, box[c + 1]!);
      x1 = Math.max(x1, box[c + 2]!);
      y1 = Math.max(y1, box[c + 3]!);
    }
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/** The steps the years of a story play in, at most. */
const STEPS = 30;

/** The year to show once `share` (0 to 1) of the time to play `from` to `to` has gone by. */
export function yearAt(from: number, to: number, share: number): number {
  const steps = Math.min(STEPS, to - from);
  if (steps <= 0 || share >= 1) return to;
  return from + Math.round(((to - from) * Math.floor(share * steps)) / steps);
}

/** The house whose arms go with a story: the one it is about, or its ruler's; -1 for none. */
export function houseOfStory(world: World, story: Story): number {
  const { kind, id } = story.subject;
  if (kind === "dynasty") return id;
  if (kind === "character") return world.society.history.characters.get(id)?.dynasty ?? -1;
  return -1;
}

/** The families whose story is one of growing and shrinking, which a chart shows best. */
const CHARTED: ReadonlySet<StoryFamily> = new Set([
  "rise",
  "fall",
  "greatness",
  "endurance",
  "peoples",
  "lost-peoples",
  "faiths",
  "lost-faiths",
]);

export const isCharted = (story: Story): boolean => CHARTED.has(familyOf(story)!);
