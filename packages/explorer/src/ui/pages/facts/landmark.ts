import {
  describeCause,
  LANDMARK_STATE,
  LANDMARK_TITLE,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { WorldIndex } from "../../../worker/index-build.js";
import { eventsOfType, type Fact } from "./common.js";
import type { Life } from "./life.js";
import { link } from "./names.js";

/** What a landmark is doing in a year, by `LANDMARK_STATE`. */
function landmarkState(world: World, id: number, s: YearState): string {
  const l = world.society.history.landmarks[id]!;
  switch (s.landmarkState[id]) {
    case LANDMARK_STATE.building:
      return `Being built, since Year ${l.begun}`;
    case LANDMARK_STATE.damaged:
      return "Damaged";
    case LANDMARK_STATE.ruined:
      return "In ruins";
    default:
      return l.built >= 0 ? `Standing, built in Year ${l.built}` : "Standing";
  }
}

export function landmarkFacts(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  s: YearState,
  life: Life,
): Fact[] {
  const h = world.society.history;
  const l = h.landmarks[ref.id]!;
  const { provinceOf } = world.provinces;
  const year = s.year;
  const out: Fact[] = [
    { label: "Kind", value: [LANDMARK_TITLE[l.kind]] },
    {
      label: "Where",
      value: [
        l.settlement >= 0
          ? link(world, "settlement", l.settlement, year)
          : link(world, "province", l.province, year),
        ...(l.course.length > 0
          ? [" to ", link(world, "province", provinceOf[l.course.at(-1)!]!, year)]
          : []),
      ],
    },
    {
      label: "Built by",
      value: [
        link(world, "realm", l.builder, l.begun),
        ...(l.builderCharacter >= 0
          ? [" under ", link(world, "character", l.builderCharacter, year)]
          : []),
      ],
    },
  ];
  if (l.kind === "statue")
    out.splice(1, 0, {
      label: "Shows",
      value: [link(world, "character", l.builderCharacter, year)],
    });
  if (l.religion >= 0)
    out.push({ label: "Faith", value: [link(world, "religion", l.religion, year)] });
  // After its ruin the other facts are those of its last year standing, but it is in ruins.
  const state = life.phase === "ended" ? "In ruins" : landmarkState(world, ref.id, s);
  out.push({ label: "State", value: [state] });
  const begun = eventsOfType(world, index, ref, "landmark-begun", year)[0];
  for (const cause of begun?.causes ?? []) {
    out.push({ label: "Why", value: describeCause(world, cause, begun!.year, begun!.id) });
  }
  return out;
}
