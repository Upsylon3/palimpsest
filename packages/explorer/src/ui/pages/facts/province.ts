import { Resource, type EntityRef, type World, type YearState } from "@palimpsest/core";
import { ownerOf } from "../../../state/year-state.js";
import type { WorldIndex } from "../../../worker/index-build.js";
import { grouped } from "../../text.js";
import { subjectEvents } from "../subject-events.js";
import { joined, type Fact } from "./common.js";
import { coinedYearOf, link, linkList } from "./names.js";
import { whyOf } from "./why.js";

const RESOURCE_NAMES: readonly (readonly [number, string])[] = [
  [Resource.Ore, "ore"],
  [Resource.Timber, "timber"],
  [Resource.Salt, "salt"],
  [Resource.Stone, "stone"],
  [Resource.Fish, "fish"],
  [Resource.Floodplain, "floodplain"],
];

/** The resources present in a province, from its cells. */
function resourcesOf(world: World, province: number): string[] {
  let bits = 0;
  for (const cell of world.provinces.provinces[province]!.cells)
    bits |= world.land.resources[cell]!;
  return RESOURCE_NAMES.filter(([bit]) => (bits & bit) !== 0).map(([, name]) => name);
}

export function provinceFacts(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  s: YearState,
): Fact[] {
  const year = s.year;
  const province = world.provinces.provinces[ref.id]!;
  const facts: Fact[] = [];
  const coined = coinedYearOf(world, ref);
  if (coined === null) facts.push({ label: "Name", value: ["Unnamed — never named"] });
  else if (coined > year)
    facts.push({ label: "Name", value: [`Unnamed — named in Year ${coined}`] });
  const people = s.provincePeople[ref.id]!;
  const ruler = ownerOf(s, ref.id);
  const settlements = world.society.history.settlements
    .filter((x) => x.province === ref.id && x.founded <= year && s.settlementAlive[x.id] === 1)
    .sort((a, b) => s.settlementPopulation[b.id]! - s.settlementPopulation[a.id]! || a.id - b.id)
    .map((x) => x.id);
  const resources = resourcesOf(world, ref.id);
  facts.push(
    {
      label: "People",
      value: people >= 0 ? [link(world, "people", people, year)] : ["Uninhabited"],
      why: whyOf(world, "people", ref.id, year),
    },
    {
      label: "Realm",
      value: ruler >= 0 ? [link(world, "realm", ruler, year)] : [people >= 0 ? "No realm" : "None"],
      why: whyOf(world, "owner", ref.id, year),
    },
    { label: "Population", value: [grouped.format(s.provincePopulation[ref.id]!)] },
    { label: "Area", value: [`${grouped.format(province.areaKm2)} km²`] },
    {
      label: "Settlements",
      value: [
        `${settlements.length}`,
        ...(settlements.length > 0 ? [": "] : []),
        ...linkList(world, "settlement", settlements, year, ""),
      ],
    },
    {
      label: "Resources",
      value: [resources.length > 0 ? resources.join(", ") : "None"],
    },
  );
  const faith = s.provinceReligion[ref.id] ?? -1;
  if (faith >= 0) {
    const why = whyOf(world, "province-religion", ref.id, year);
    facts.push({ label: "Faith", value: [link(world, "religion", faith, year)], why });
  }
  const events = world.society.history.events;
  const changes = subjectEvents(index, ref)
    .map((id) => events[id]!)
    .filter((e) => e.year <= year);
  const converted = changes.flatMap((e) =>
    e.type !== "province-converted"
      ? []
      : e.effects.flatMap((x) =>
          x.kind === "province-religion" && x.province === ref.id && x.religion >= 0
            ? [[`Year ${e.year}: `, link(world, "religion", x.religion, e.year)]]
            : [],
        ),
  );
  if (converted.length > 0) facts.push({ label: "Conversions", value: joined(converted, "\n") });
  const assimilated = changes.flatMap((e) =>
    e.type !== "province-assimilated" || e.peoples.length < 2
      ? []
      : [
          [
            `Year ${e.year}: `,
            link(world, "people", e.peoples[0]!, e.year),
            " became ",
            link(world, "people", e.peoples[1]!, e.year),
          ],
        ],
  );
  if (assimilated.length > 0)
    facts.push({ label: "Assimilated", value: joined(assimilated, "\n") });
  return facts;
}
