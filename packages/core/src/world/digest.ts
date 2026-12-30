import { Hasher } from "../hash";
import type { MeshData } from "../geometry/mesh";
import type { Society } from "../history/types";
import type { Geography, World } from "./types";

/** Feeds section 3 of the world digest (the mesh) to `h`. */
function feedMesh(h: Hasher, m: MeshData): void {
  if (m.kind === "round") {
    h.update(m.kind).update(m.radius).update(m.cellCount);
    h.update(m.spaceX).update(m.spaceY).update(m.spaceZ).update(m.area);
    h.update(m.neighborStart).update(m.neighborList).update(m.corner);
    h.update(m.cornerX).update(m.cornerY).update(m.cornerZ);
    return;
  }
  h.update(m.kind).update(m.width).update(m.height).update(m.cellCount);
  h.update(m.x).update(m.y).update(m.area);
  h.update(m.neighborStart).update(m.neighborList);
  h.update(m.polygonStart).update(m.polygonX).update(m.polygonY);
  h.update(m.isMapEdge);
}

/** Feeds sections 3 to 7 of the world digest (the geography) to `h`. */
function feedGeography(h: Hasher, g: Geography): void {
  feedMesh(h, g.mesh);

  h.update(g.isLand).update(g.elevation).update(g.plateOf);
  h.update(g.latitude).update(g.temperature).update(g.precipitation);
  h.update(g.biome).update(g.landmassOf).update(g.waterBodyOf);

  h.update(g.plates.length);
  for (const p of g.plates) {
    h.update(p.id)
      .update(p.continental ? 1 : 0)
      .update(p.driftX)
      .update(p.driftY);
    if (p.axis !== undefined) h.update(p.axis.x).update(p.axis.y).update(p.axis.z);
  }

  const hy = g.hydrology;
  h.update(hy.downhill).update(hy.discharge).update(hy.lakeOf).update(hy.dryBasins);
  h.update(hy.lakes.length);
  for (const l of hy.lakes) {
    h.update(l.id)
      .update(l.cells)
      .update(l.surface)
      .update(l.endorheic ? 1 : 0);
    h.update(l.outlet).update(l.inflow).update(l.outflow);
  }
  h.update(hy.rivers.length);
  for (const r of hy.rivers) {
    h.update(r.id).update(r.cells).update(r.endsIn).update(r.joins).update(r.dischargeAtEnd);
  }

  h.update(g.landmasses.length);
  for (const l of g.landmasses) {
    h.update(l.id).update(l.cellCount).update(l.areaKm2).update(l.kind);
  }
  h.update(g.waterBodies.length);
  for (const w of g.waterBodies) h.update(w.id).update(w.kind).update(w.areaKm2);
}

/** JSON with object keys sorted, so equal plain values always give the same text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return (
      "{" +
      Object.keys(record)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(record[k]))
        .join(",") +
      "}"
    );
  }
  return JSON.stringify(value) ?? "null";
}

/** Feeds section 10 of the world digest (the society) to `h`. */
function feedSociety(h: Hasher, so: Society): void {
  const ints = (list: readonly number[]): Int32Array => Int32Array.from(list);

  h.update(so.languages.length);
  for (const l of so.languages) {
    h.update(l.id).update(l.parent).update(l.born).update(l.nameId);
    h.update(canonical(l.phonology)).update(canonical(l.orthography));
    h.update(canonical(l.morphology)).update(canonical(l.lexicon)).update(canonical(l.changes));
  }

  h.update(so.peoples.length);
  for (const p of so.peoples) {
    h.update(p.id).update(p.nameId).update(p.languageId).update(p.parent);
    h.update(p.originProvince).update(p.founded).update(p.ended);
    h.update(p.culture.subsistence)
      .update(p.culture.seafaring)
      .update(p.culture.martial)
      .update(p.culture.mercantile);
  }

  h.update(so.names.length);
  for (const n of so.names) {
    h.update(n.id).update(n.text).update(n.gloss).update(n.languageId);
    h.update(n.concepts.length);
    for (const c of n.concepts) h.update(c);
    h.update(n.kind).update(n.coinedYear).update(n.coinedBy);
  }

  const f = so.features;
  h.update(f.landmass).update(f.waterBody).update(f.river).update(f.lake).update(f.province);
  h.update(f.range).update(f.volcano);

  const hi = so.history;
  h.update(hi.years);
  h.update(hi.events.length);
  for (const e of hi.events) {
    h.update(e.id).update(e.year).update(e.type).update(e.province).update(e.cell);
    h.update(ints(e.realms)).update(ints(e.peoples)).update(ints(e.settlements));
    h.update(ints(e.wars)).update(ints(e.provinces));
    h.update(canonical(e.causes)).update(canonical(e.effects));
    h.update(e.notable ? 1 : 0);
    h.update(canonical(e.subjects)).update(e.actor);
  }
  h.update(hi.snapshots.length);
  for (const s of hi.snapshots) {
    h.update(s.year).update(s.provincePopulation).update(s.provincePeople).update(s.provinceOwner);
    h.update(s.settlementPopulation).update(s.settlementAlive).update(s.settlementRole);
    h.update(s.realmAlive).update(s.realmCapital).update(s.realmGovernment);
    h.update(s.warActive).update(s.peopleAlive);
    h.update(s.realmRuler).update(s.realmRegent).update(s.realmLaw);
    h.update(s.realmWealth).update(s.routeActive);
    h.update(s.realmOverlord).update(s.treatyActive);
    h.update(s.provinceReligion).update(s.realmReligion).update(s.epidemicActive);
    h.update(s.peopleCulture).update(s.settlementName).update(s.realmInnovations);
    h.update(s.landmarkState);
  }
  h.update(hi.settlements.length);
  for (const x of hi.settlements) {
    h.update(x.id).update(x.nameId).update(x.province).update(x.cell);
    h.update(x.founded).update(x.abandoned).update(x.people);
    h.update(x.names.length);
    for (const n of x.names) h.update(n.year).update(n.nameId);
  }
  h.update(hi.realms.length);
  for (const r of hi.realms) {
    h.update(r.id).update(r.nameId).update(r.founded).update(r.ended);
    h.update(r.people).update(r.foundingEvent).update(r.law);
  }
  h.update(hi.wars.length);
  for (const w of hi.wars) {
    h.update(w.id).update(w.attacker).update(w.defender).update(w.started).update(w.ended);
    h.update(ints(w.goal)).update(w.outcome).update(w.goalKind);
    h.update(ints(w.attackerAllies)).update(ints(w.defenderAllies));
    h.update(w.claimant).update(w.good);
  }
  h.update(hi.characters.length);
  for (const c of hi.characters) {
    h.update(c.id).update(c.nameId).update(c.sex).update(c.born).update(c.died);
    h.update(c.father).update(c.mother).update(c.dynasty).update(c.people).update(c.birthProvince);
    h.update(c.traits.join(" ")).update(c.roles.join(" "));
  }
  h.update(hi.reigns.length);
  for (const r of hi.reigns) {
    h.update(r.id).update(r.realm).update(r.ruler).update(r.start).update(r.end);
    h.update(r.how).update(r.out).update(r.regent).update(r.regencyEnd).update(r.dynasty);
  }
  h.update(hi.dynasties.length);
  for (const d of hi.dynasties) {
    h.update(d.id).update(d.nameId).update(d.seat).update(d.founder).update(d.founded);
    h.update(d.parent).update(d.extinct).update(canonical(d.arms));
  }
  h.update(hi.marriages.length);
  for (const m of hi.marriages) {
    h.update(m.id).update(m.husband).update(m.wife).update(m.year).update(m.ended).update(m.treaty);
  }
  h.update(hi.routes.length);
  for (const r of hi.routes) {
    h.update(r.id).update(r.from).update(r.to).update(r.mode).update(ints(r.provinces));
    h.update(r.opened).update(r.closed).update(r.volume);
    for (const c of r.cargo) h.update(c.year).update(c.goods.join(" "));
  }
  h.update(hi.sources.length);
  for (const s of hi.sources) {
    h.update(s.id).update(s.good).update(ints(s.provinces)).update(s.found).update(s.spent);
  }
  h.update(hi.crafts.length);
  for (const c of hi.crafts) {
    h.update(c.id).update(c.good).update(c.settlement).update(c.since).update(c.until);
    h.update(c.from);
  }
  h.update(hi.roads.length);
  for (const r of hi.roads) {
    h.update(r.id).update(r.good).update(r.begun).update(r.ended);
    for (const c of r.courses) h.update(c.year).update(ints(c.stops));
  }
  h.update(hi.treaties.length);
  for (const t of hi.treaties) {
    h.update(t.id).update(t.kind).update(t.year).update(t.ended).update(ints(t.parties));
    h.update(t.war).update(ints(t.provinces)).update(t.tribute);
  }
  h.update(hi.religions.length);
  for (const r of hi.religions) {
    h.update(r.id).update(r.nameId).update(r.people).update(r.origin).update(r.parent);
    h.update(r.founder).update(r.founded).update(r.ended).update(r.aspects.join(" "));
    h.update(r.proselytizing ? 1 : 0).update(ints(r.holySites));
    for (const t of r.asks) h.update(t.ask).update(t.from).update(t.until);
  }
  h.update(hi.epidemics.length);
  for (const e of hi.epidemics) {
    h.update(e.id).update(e.kind).update(e.origin).update(e.began).update(e.ended);
    h.update(e.deaths)
      .update(e.population)
      .update(ints(e.realms))
      .update(ints(e.provinces))
      .update(ints(e.infected));
  }
  h.update(hi.innovations.length);
  for (const r of hi.innovations)
    h.update(r.innovation).update(r.year).update(r.realm).update(r.province);
  h.update(hi.landmarks.length);
  for (const l of hi.landmarks) {
    h.update(l.id).update(l.kind).update(l.nameId).update(l.province).update(l.cell);
    h.update(l.settlement).update(l.builder).update(l.builderCharacter).update(l.religion);
    h.update(l.begun).update(l.built).update(l.ruined).update(l.course.join());
  }
  h.update(hi.books.length);
  for (const b of hi.books) {
    h.update(b.id).update(b.kind).update(b.author).update(b.year).update(b.settlement);
    h.update(b.about?.kind ?? "")
      .update(b.about?.id ?? -1)
      .update(b.form)
      .update(b.words.join());
    for (const c of b.copies) h.update(c.settlement).update(c.from).update(c.until);
    h.update(b.lost);
  }
  h.update(hi.treasures.length);
  for (const t of hi.treasures) {
    h.update(t.id).update(t.kind).update(t.nameId).update(t.good).update(t.made);
    h.update(t.settlement)
      .update(t.about?.kind ?? "")
      .update(t.about?.id ?? -1);
    for (const s of t.stays) {
      h.update(s.settlement).update(s.how).update(s.event).update(s.from).update(s.until);
      h.update(s.religion);
    }
    h.update(t.ended);
  }
}

/**
 * The digest of the geography alone: sections 3 to 7 of `worldDigest` (mesh, per-cell arrays,
 * plates, hydrology, landmasses and water bodies), without the version or the settings. Later
 * milestones add layers on top of the geography and must never change it, so this value stays
 * the same for a given seed across versions.
 */
export function geographyDigest(world: World): string {
  const h = new Hasher();
  feedGeography(h, world.geography);
  return h.digest();
}

/**
 * A 128-bit digest (32 hex characters) of a whole world. Two worlds have the same digest only if
 * they are identical, so it is the check for determinism and for unintended changes.
 *
 * Fed to one `Hasher`, in this order (a change to the order or the content changes every
 * digest, so it needs a GENERATOR_VERSION bump):
 * 1. the generator version;
 * 2. every `ResolvedSettings` field, in sorted key order (key, then value);
 * 3. the mesh data: width, height, cellCount, then x, y, area, neighborStart, neighborList,
 *    polygonStart, polygonX, polygonY, isMapEdge; of a planet radius, cellCount, then spaceX,
 *    spaceY, spaceZ, area, neighborStart, neighborList, corner, cornerX, cornerY, cornerZ;
 * 4. the per-cell arrays: isLand, elevation, plateOf, latitude, temperature, precipitation,
 *    biome, landmassOf, waterBodyOf;
 * 5. the plates (count, then id, continental, driftX, driftY each, and on a planet the axis);
 * 6. the hydrology: downhill, discharge, lakeOf, dryBasins, then the lakes (count, then id,
 *    cells, surface, endorheic, outlet, inflow, outflow each) and the rivers (count, then id,
 *    cells, endsIn, joins, dischargeAtEnd each);
 * 7. the landmasses (id, cellCount, areaKm2, kind) and the water bodies (id, kind, areaKm2);
 * 8. the cells of the volcanoes;
 * 9. the land: fertility, capacity, resources, siteQuality;
 * 10. the provinces: provinceOf, the count, then id, cells, seat, landmass, areaKm2, capacity and
 *    coastal of each, then adjacencyStart, adjacency, borderKm, seaLinkStart, seaLinks, seaKm;
 * 11. the society, in this order:
 *     - languages: the count, then per language id, parent, born, nameId, and its phonology,
 *       orthography, morphology, lexicon and changes each as canonical JSON (keys sorted);
 *     - peoples: the count, then per people id, nameId, languageId, parent, originProvince,
 *       founded, ended, and the culture's subsistence, seafaring, martial and mercantile;
 *     - names: the count, then per record id, text, gloss, languageId, the number of concepts and
 *       each concept, kind, coinedYear, coinedBy;
 *     - feature names: landmass, waterBody, river, lake, province, range, volcano;
 *     - history: years; the event count, then per event id, year, type, province, cell, the
 *       realms, peoples, settlements, wars and provinces lists as Int32 arrays, the causes and
 *       the effects each as canonical JSON, notable (0 or 1), the subjects as canonical JSON,
 *       actor;
 *     - snapshots: the count, then per snapshot year, provincePopulation, provincePeople,
 *       provinceOwner, settlementPopulation, settlementAlive, settlementRole, realmAlive,
 *       realmCapital, realmGovernment, warActive, peopleAlive, realmRuler, realmRegent,
 *       realmLaw, realmWealth, routeActive, realmOverlord, treatyActive, provinceReligion,
 *       realmReligion, epidemicActive, peopleCulture, settlementName, realmInnovations,
 *       landmarkState;
 *     - settlements: the count, then id, nameId, province, cell, founded, abandoned, people,
 *       and the count of its names, then the year and nameId of each;
 *     - realms: the count, then id, nameId, founded, ended, people, foundingEvent, law;
 *     - wars: the count, then id, attacker, defender, started, ended, the goal as an Int32
 *       array, outcome, goalKind, attackerAllies and defenderAllies as Int32 arrays, claimant,
 *       good;
 *     - characters: the count, then id, nameId, sex, born, died, father, mother, dynasty,
 *       people, birthProvince, the traits and the roles each joined by spaces;
 *     - reigns: the count, then id, realm, ruler, start, end, how, out, regent, regencyEnd,
 *       dynasty;
 *     - dynasties: the count, then id, nameId, seat, founder, founded, parent, extinct, the
 *       arms as canonical JSON;
 *     - marriages: the count, then id, husband, wife, year, ended, treaty;
 *     - routes: the count, then id, from, to, mode, provinces, goods, opened, closed, volume;
 *     - treaties: the count, then id, kind, year, ended, parties and provinces as Int32 arrays,
 *       war, tribute;
 *     - religions: the count, then id, nameId, people, origin, parent, founder, founded, ended,
 *       the aspects joined by spaces, proselytizing (0 or 1), holySites as an Int32 array,
 *       then ask, from and until of each thing it asks;
 *     - epidemics: the count, then id, kind, origin, began, ended, deaths, population, and realms,
 *       provinces and infected as Int32 arrays;
 *     - innovations: the count, then innovation, year, realm and province of each;
 *     - landmarks: the count, then every field in declaration order.
 *
 * `geographyDigest` covers sections 3 to 7 only.
 */
export function worldDigest(world: World): string {
  const h = new Hasher();
  const g = world.geography;
  h.update(world.generatorVersion);

  const settings = world.settings as unknown as Record<string, string | number>;
  for (const key of Object.keys(settings).sort()) {
    h.update(key);
    h.update(settings[key]!);
  }

  feedGeography(h, g);
  h.update(g.volcanoes);

  const land = world.land;
  h.update(land.fertility).update(land.capacity);
  h.update(land.resources).update(land.siteQuality);

  const pm = world.provinces;
  h.update(pm.provinceOf).update(pm.provinces.length);
  for (const p of pm.provinces) {
    h.update(p.id).update(p.cells).update(p.seat).update(p.landmass);
    h.update(p.areaKm2)
      .update(p.capacity)
      .update(p.coastal ? 1 : 0);
  }
  h.update(pm.adjacencyStart).update(pm.adjacency).update(pm.borderKm);
  h.update(pm.seaLinkStart).update(pm.seaLinks).update(pm.seaKm);

  feedSociety(h, world.society);

  return h.digest();
}
