import type { Cause, ConditionCode } from "../history/types";
import type { World } from "../world/types";
import type { SentencePart } from "./entity";
import { Linker, group, parts, plural } from "./parts";
import type { Piece } from "./parts";

type Condition = Extract<Cause, { kind: "condition" }>;

const CONDITIONS: Record<ConditionCode, (w: Linker, c: Condition) => Piece[]> = {
  "fertile-land": (w, c) => [
    "the land of ",
    w.link("province", c.province, "the homeland"),
    " was fertile, feeding about ",
    c.value.toFixed(1),
    " people for each km²",
  ],
  "population-pressure": (w, c) => [
    "the people of ",
    w.link("province", c.province, "the homeland"),
    " had filled ",
    `${Math.round(c.value * 100)} % of what the land could feed`,
  ],
  "sea-crossing": (w, c) => [
    w.link("province", c.province, "the shore"),
    " lay ",
    `${Math.round(c.value)} km`,
    " across the sea from the new land",
  ],
  growth: (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the realm"), " had grown"]
      : ["the population of ", w.link("province", c.province, "the land"), " had grown"],
  decline: (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the realm"), " had lost its strength"]
      : ["the population of ", w.link("province", c.province, "the land"), " had fallen"],
  "bad-harvest": (w, c) => [
    "the harvest failed around ",
    w.link("province", c.province, "the settled lands"),
    `, and about ${group(c.value)} people were lost`,
  ],
  "distance-from-kin": (w, c) => [
    w.link("province", c.province, "the new lands"),
    ` lay about ${group(c.value)} km from the homeland of the `,
    w.link("people", c.people, "people"),
  ],
  "separated-by-sea": (w, c) => [
    w.link("province", c.province, "the new lands"),
    ` had been cut off by the sea from the rest of the `,
    w.link("people", c.people, "people"),
    ` for ${plural(Math.round(c.value), "year", "years")}`,
  ],
  kinship: (w, c) => [
    "the ",
    w.link("people", c.people, "people"),
    " of ",
    w.link("province", c.province, "the province"),
    " were also found in ",
    w.link("realm", c.realm, "the realm"),
  ],
  "claim-on-kin": (w, c) => [
    w.link("realm", c.realm, "the rival"),
    ` held ${plural(Math.round(c.value), "province", "provinces")} of the `,
    w.link("people", c.people, "people"),
    ", among them ",
    w.link("province", c.province, "one"),
  ],
  "border-dispute": (w, c) => [
    w.link("province", c.province, "the border lands"),
    ` shared ${Math.round(c.value)} km of border with `,
    w.link("realm", c.realm, "the neighbour"),
  ],
  "strength-advantage": (w, c) => [
    "the forces of the ",
    w.link("people", c.people, "attacker"),
    ` were about ${c.value.toFixed(1)} times those of `,
    w.link("realm", c.realm, "the defender"),
  ],
  grievance: (w, c) =>
    c.province >= 0
      ? [
          w.link("province", c.province, "the province"),
          " chafed under the rule of ",
          w.link("realm", c.realm, "the realm"),
        ]
      : [
          "the ",
          w.link("people", c.people, "people"),
          " remembered a defeat by ",
          w.link("realm", c.realm, "the realm"),
          ` ${plural(Math.round(c.value), "year", "years")} before`,
        ],
  "foreign-rule": (w, c) => [
    w.link("province", c.province, "the province"),
    ", home of the ",
    w.link("people", c.people, "people"),
    ", was ruled by ",
    w.link("realm", c.realm, "a realm"),
    " of another people",
  ],
  overextension: (w, c) => [
    w.link("province", c.province, "the province"),
    ` lay ${plural(Math.round(c.value), "step", "steps")} from the capital of `,
    w.link("realm", c.realm, "the realm"),
  ],
  "lost-capital": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had lost its capital",
    c.province >= 0 ? [" in ", w.link("province", c.province, "its province")] : "",
  ],
  // Interim phrases for the ruler conditions until characters can be named (part 1, Task 10 of
  // the milestone 3 plan replaces these).
  "old-age": () => ["old age had come"],
  illness: () => ["an illness struck"],
  "childhood-illness": () => ["a childhood illness struck"],
  childbirth: () => ["a birth had gone badly"],
  match: () => ["a match was sought"],
  "succession-law": (w, c) => ["the law of ", w.link("realm", c.realm, "the realm"), " decided"],
  "minor-heir": () => ["the heir was a child"],
  "line-ended": () => ["the ruling line had ended"],
  "ruler-ambition": (w, c) => [
    "the ruler of ",
    w.link("realm", c.realm, "the realm"),
    " was ambitious",
  ],
  "inept-rule": (w, c) => ["the ruler of ", w.link("realm", c.realm, "the realm"), " ruled poorly"],
  "cruel-rule": (w, c) => ["the ruler of ", w.link("realm", c.realm, "the realm"), " was cruel"],
  "commander-valour": () => ["a commander fought bravely"],
  "famous-general": () => ["a general had won renown"],
  "passed-over": () => ["a claimant had been passed over"],
};

/**
 * Why an event happened, as a phrase that follows "because": an earlier event is a link to it
 * ("the battle in Year 201"), a condition a sentence about its province, realm and people.
 * Only the entities the cause itself names are linked. The names are those of `year`, or with
 * `beforeEvent` those of the moment just before that event.
 */
export function describeCause(
  world: World,
  cause: Cause,
  year: number,
  beforeEvent?: number,
): SentencePart[] {
  const w = new Linker(world, year, beforeEvent);
  if (cause.kind === "event") {
    const link = w.link("event", cause.event, "an earlier event");
    // A conquest is told with its conqueror, so a fall can be read back to who brought it.
    const earlier = world.society.history.events[cause.event];
    if (earlier?.type === "province-conquered" && earlier.realms[0] !== undefined) {
      return parts(link, ", by ", w.link("realm", earlier.realms[0], "a realm"));
    }
    return link;
  }
  return parts(...CONDITIONS[cause.code](w, cause));
}
