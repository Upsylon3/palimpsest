import { generateWorld, type EntityKind } from "@palimpsest/core";
import { expect, test } from "vitest";
import { seriesOf } from "../../src/ui/charts/series.js";

test("realm land at each snapshot", () => {
  const world = generateWorld({ seed: "pages", size: "tiny", historyYears: 1500 });
  const h = world.society.history;
  const present = h.snapshots[h.snapshots.length - 1]!;
  expect(present.year).toBe(h.years);
  // The realm with the most provinces now: a long life, so a chart of many points.
  const counts = h.realms.map((r) => present.provinceOwner.filter((o) => o === r.id).length);
  const realm = counts.indexOf(Math.max(...counts));
  const [land, people] = seriesOf(world, { kind: "realm", id: realm });
  expect(land!.label).toBe("Provinces");
  expect(people!.label).toBe("People");
  const alive = h.snapshots.filter((s) => s.realmAlive[realm] === 1);
  expect(alive.length).toBeGreaterThan(2);
  expect(land!.points.map((p) => p.year)).toEqual(alive.map((s) => s.year));
  alive.forEach((s, i) => {
    expect(land!.points[i]!.value, `Year ${s.year}`).toBe(
      s.provinceOwner.filter((o) => o === realm).length,
    );
  });
  expect(land!.points.at(-1)!.year).toBe(h.years);
  // No NaN anywhere: every series of every realm, faith, people and the world is finite.
  const refs: Array<{ kind: EntityKind; id: number }> = [
    { kind: "world", id: 0 },
    ...h.realms.map((r) => ({ kind: "realm" as const, id: r.id })),
    ...h.religions.map((r) => ({ kind: "religion" as const, id: r.id })),
    ...world.society.peoples.map((p) => ({ kind: "people" as const, id: p.id })),
  ];
  for (const ref of refs) {
    for (const s of seriesOf(world, ref)) {
      for (const p of s.points)
        expect(Number.isFinite(p.value), `${ref.kind} ${ref.id}`).toBe(true);
    }
  }
});
