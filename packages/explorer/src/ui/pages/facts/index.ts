import type { EntityRef, World, YearState } from "@palimpsest/core";
import type { WorldIndex } from "../../../worker/index-build.js";
import { characterFacts } from "./character.js";
import { capitaliseValue, STATUS_LABEL, withYears, type Fact } from "./common.js";
import { dynastyFacts } from "./dynasty.js";
import { epidemicFacts } from "./epidemic.js";
import { eventFacts } from "./event.js";
import { featureFacts } from "./feature.js";
import { goodFacts } from "./good.js";
import { innovationFacts } from "./innovation.js";
import { landmarkFacts } from "./landmark.js";
import { languageFacts } from "./language.js";
import { lifeOf, recordExists, stateOf, statusFact } from "./life.js";
import { peopleFacts } from "./people.js";
import { provinceFacts } from "./province.js";
import { realmFacts } from "./realm.js";
import { religionFacts } from "./religion.js";
import { roadFacts } from "./road.js";
import { routeFacts } from "./route.js";
import { settlementFacts } from "./settlement.js";
import { warFacts } from "./war.js";
import { worldFacts } from "./world.js";
import { bookFacts, bookLists } from "./book.js";
import { treasureFacts, treasureLists } from "./treasure.js";

export { STATUS_LABEL, yearsText, type Fact } from "./common.js";
export { link, nameLine, titleOf } from "./names.js";
export { existsAt, lifeOf, recordExists } from "./life.js";
export { relationReasons, relationsOf, relationWord } from "./relations.js";
export { endedHow, reignTitle } from "./character.js";
export { ownerRows, type OwnerRow } from "./treasure.js";

/**
 * The key facts of a page at the year of `state`, as sentences whose refs open pages. An entity
 * with a life span says only "Not yet founded" before it (or "Not yet begun" for a war), and
 * after it says it ended and then gives the facts of its last year. A fact only links entities
 * that exist by the year it speaks of.
 */
export function keyFacts(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  state: YearState,
): Fact[] {
  if (!recordExists(world, ref)) {
    return [{ label: STATUS_LABEL, value: ["Nothing is known of this."] }];
  }
  const life = lifeOf(world, ref, state.year);
  const status = statusFact(ref, life);
  if (life.phase === "unborn") {
    return status === null ? [] : [{ ...status, value: withYears(status.value) }];
  }
  // After the end the facts are those of the last year of life.
  const s = life.phase === "ended" ? stateOf(world, Math.max(life.from, life.at - 1)) : state;
  const facts = ((): Fact[] => {
    switch (ref.kind) {
      case "realm":
        return realmFacts(world, ref, s);
      case "province":
        return provinceFacts(world, index, ref, state);
      case "settlement":
        return settlementFacts(world, ref, s, life);
      case "people":
        return peopleFacts(world, ref, s);
      case "language":
        return languageFacts(world, ref, state.year);
      case "war":
        return warFacts(world, index, ref, state.year);
      case "event":
        return eventFacts(world, ref, state.year);
      case "world":
        return worldFacts(world, state);
      case "landmass":
      case "water":
      case "lake":
      case "river":
      case "range":
      case "volcano":
        return featureFacts(world, ref, state.year);
      case "character":
        return characterFacts(world, ref, life, s);
      case "dynasty":
        return dynastyFacts(world, ref, s);
      case "religion":
        return religionFacts(world, ref, s);
      case "landmark":
        return landmarkFacts(world, index, ref, s, life);
      case "epidemic":
        return epidemicFacts(world, index, ref, s, life);
      case "innovation":
        return innovationFacts(world, index, ref, s);
      case "route":
        return routeFacts(world, ref, s);
      case "good":
        return goodFacts(world, ref, s);
      case "road":
        return roadFacts(world, ref, state.year);
      case "book":
        return bookFacts(world, ref, state.year);
      case "treasure":
        return treasureFacts(world, ref, state.year);
      default:
        return [];
    }
  })();
  facts.push(...bookLists(world, ref, state.year), ...treasureLists(world, ref, state.year));
  const told = facts.map((f) =>
    f.label === "Sample words" ? f : { ...f, value: withYears(capitaliseValue(f.value)) },
  );
  return status === null ? told : [{ ...status, value: withYears(status.value) }, ...told];
}
