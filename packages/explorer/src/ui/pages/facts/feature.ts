import type { EntityRef, World } from "@palimpsest/core";
import { grouped } from "../../text.js";
import type { Fact } from "./common.js";
import { existsAt } from "./life.js";
import { coinedYearOf, link, nameIdOf } from "./names.js";

export function featureFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const facts: Fact[] = [];
  const coined = coinedYearOf(world, ref);
  if (coined === null) facts.push({ label: "Name", value: ["Unnamed — never named"] });
  else if (coined > year)
    facts.push({ label: "Name", value: [`Unnamed — named in Year ${coined}`] });
  else {
    const record = world.society.names[nameIdOf(world, ref)]!;
    const by =
      record.coinedBy >= 0 && existsAt(world, { kind: "people", id: record.coinedBy }, year)
        ? [" by the ", link(world, "people", record.coinedBy, year)]
        : [];
    facts.push({ label: "Named", value: [`Year ${record.coinedYear}`, ...by] });
  }
  const g = world.geography;
  switch (ref.kind) {
    case "landmass": {
      const m = g.landmasses[ref.id]!;
      facts.push(
        { label: "Kind", value: [m.kind] },
        { label: "Area", value: [`${grouped.format(m.areaKm2)} km²`] },
      );
      break;
    }
    case "water": {
      const b = g.waterBodies[ref.id]!;
      facts.push(
        { label: "Kind", value: [b.kind] },
        { label: "Area", value: [`${grouped.format(b.areaKm2)} km²`] },
      );
      break;
    }
    case "lake": {
      const l = g.hydrology.lakes.find((x) => x.id === ref.id);
      if (l === undefined) break;
      facts.push(
        { label: "Surface height", value: [`${grouped.format(l.surface)} m`] },
        { label: "Inflow", value: [`${grouped.format(l.inflow)} m³/s`] },
        {
          label: "Drains",
          value: [l.endorheic ? "Nowhere (it has no outlet)" : "Through an outlet"],
        },
      );
      break;
    }
    case "river": {
      const r = g.hydrology.rivers.find((x) => x.id === ref.id);
      if (r === undefined) break;
      const ends = { sea: "the sea", lake: "a lake", river: "another river", basin: "a dry basin" };
      facts.push(
        { label: "Discharge", value: [`${grouped.format(r.dischargeAtEnd)} m³/s`] },
        { label: "Ends in", value: [ends[r.endsIn]] },
      );
      break;
    }
    case "volcano": {
      const c = g.volcanoes[ref.id]!;
      facts.push(
        { label: "Height", value: [`${grouped.format(Math.round(g.elevation[c]!))} m`] },
        { label: "In", value: [link(world, "province", world.provinces.provinceOf[c]!, year)] },
      );
      break;
    }
  }
  return facts;
}
