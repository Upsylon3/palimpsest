import {
  captivities,
  reignsOf,
  throneTitle,
  type EntityRef,
  type Reign,
  type SentencePart,
  type World,
  type YearState,
} from "@palimpsest/core";
import { childrenOf, marriagesOf, regenciesOf, spouseIn } from "../../family.js";
import { joined, yearsText, type Fact } from "./common.js";
import { existsAt, type Life } from "./life.js";
import { link, linkList, realmBare } from "./names.js";

/** "King of Grogrima (Year 1204 to 1261)", titled as the realm stood in `year` or at the end. */
export function reignTitle(world: World, reign: Reign, year: number): SentencePart[] {
  const h = world.society.history;
  const at = reign.end >= 0 && reign.end < year ? reign.end : year;
  return [
    `${throneTitle(h, reign, at)} of `,
    realmBare(world, reign.realm),
    " (",
    ...yearsText(reign.start, reign.end, year),
    ")",
  ];
}

/** How a reign that is over ended, where it was not a quiet death; worlds of before 1.5 keep no word of it. */
const ENDED: Partial<Record<Reign["out"], string>> = {
  plague: ", died of the plague",
  accident: ", died in an accident",
  murder: ", murdered",
  abdication: ", laid down the crown",
  deposed: ", deposed",
  battle: ", fell in battle",
  sea: ", drowned at sea",
  captivity: ", died a prisoner",
};

export const endedHow = (reign: Reign, year: number): string =>
  reign.end >= 0 && reign.end <= year ? (ENDED[reign.out] ?? "") : "";

export function characterFacts(world: World, ref: EntityRef, life: Life, s: YearState): Fact[] {
  const h = world.society.history;
  const c = h.characters.get(ref.id)!;
  const year = s.year;
  // The page of the dead shows their last year alive; what ended with them is over all the same.
  const told = life.phase === "ended" ? c.died : year;
  const out: Fact[] = [];
  const born: SentencePart[] = [c.born < 0 ? "Before Year 0" : `Year ${c.born}`];
  if (c.birthProvince >= 0) {
    born.push(", in ", link(world, "province", c.birthProvince, Math.max(0, c.born)));
  }
  out.push({ label: "Born", value: born });
  if (life.phase === "ended") out.push({ label: "Age at death", value: [`${c.died - c.born}`] });
  else out.push({ label: "Age", value: [`${year - c.born}`] });
  if (c.dynasty >= 0 && existsAt(world, { kind: "dynasty", id: c.dynasty }, year)) {
    out.push({ label: "House", value: [link(world, "dynasty", c.dynasty, year)] });
  }
  if (c.people >= 0) out.push({ label: "People", value: [link(world, "people", c.people, year)] });
  const reigns = reignsOf(h, ref.id).filter((r) => r.start <= told);
  if (reigns.length > 0) {
    out.push({
      label: reigns.length === 1 ? "Title" : "Titles",
      value: joined(
        reigns.map((r) => [
          ...reignTitle(world, r, told),
          endedHow(r, told),
          ...(r.regent >= 0 && r.start <= told
            ? [
                ", under the regency of ",
                link(world, "character", r.regent, year),
                r.regencyEnd >= 0 && r.regencyEnd <= told ? ` until Year ${r.regencyEnd}` : "",
              ]
            : []),
        ]),
        "; ",
      ),
    });
  }
  const statue = h.landmarks.find(
    (l) => l.kind === "statue" && l.builderCharacter === ref.id && l.begun <= told,
  );
  if (statue !== undefined) {
    out.push({
      label: "Statue",
      value: [
        "At ",
        link(world, "settlement", statue.settlement, year),
        ", ",
        link(world, "landmark", statue.id, year),
        statue.ruined >= 0 && statue.ruined <= year ? `, until Year ${statue.ruined}` : "",
      ],
    });
  }
  const prisons = captivities(h).filter((x) => x.ruler === ref.id && x.from <= told);
  if (prisons.length > 0) {
    out.push({
      label: "Prisoner",
      value: joined(
        prisons.map((x) => [
          "of ",
          realmBare(world, x.captor),
          " (",
          ...yearsText(x.from, x.to, told),
          ")",
        ]),
        "; ",
      ),
    });
  }
  const governed = captivities(h).flatMap((x) =>
    x.regents.flatMap((r) => (r.id === ref.id && r.from <= told ? [{ ...x, ...r }] : [])),
  );
  if (governed.length > 0) {
    out.push({
      label: "Governed",
      value: joined(
        governed.map((x) => [
          realmBare(world, x.realm),
          " while ",
          link(world, "character", x.ruler, year),
          " was a prisoner (",
          ...yearsText(x.from, x.to, told),
          ")",
        ]),
        "; ",
      ),
    });
  }
  const regencies = regenciesOf(h, ref.id).filter((r) => r.start <= told);
  if (regencies.length > 0) {
    out.push({
      label: "Regent",
      value: joined(
        regencies.map((r) => [
          "of ",
          realmBare(world, r.realm),
          " for ",
          link(world, "character", r.ruler, year),
          " (",
          ...yearsText(r.start, r.regencyEnd, told),
          ")",
        ]),
        "; ",
      ),
    });
  }
  for (const [label, id] of [
    ["Father", c.father],
    ["Mother", c.mother],
  ] as const) {
    if (id >= 0) out.push({ label, value: [link(world, "character", id, year)] });
  }
  const marriages = marriagesOf(h, ref.id).filter((m) => m.year <= year);
  if (marriages.length > 0) {
    out.push({
      label: marriages.length === 1 ? "Consort" : "Consorts",
      value: joined(
        marriages.map((m) => [
          link(world, "character", spouseIn(m, ref.id), year),
          ` (married Year ${m.year})`,
        ]),
        ", ",
      ),
    });
  }
  const children = childrenOf(h, ref.id).filter((k) => h.characters.get(k)!.born <= year);
  if (children.length > 0) {
    out.push({ label: "Children", value: linkList(world, "character", children, year) });
  }
  if (c.traits.length > 0) out.push({ label: "Traits", value: [c.traits.join(", ")] });
  return out;
}
