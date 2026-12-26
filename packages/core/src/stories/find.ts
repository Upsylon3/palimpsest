import { dlog } from "../math/dmath";
import { GOODS } from "../history/goods";
import type { World } from "../world/types";
import { BASELINE, rarity, scaled, type Baseline } from "./baseline";
import { chronicleOf, idAt, kmBetween, provincesWith, type Chronicle } from "./chronicle";
import { DETECTORS, type Detector } from "./detectors";
import type { Finding, Stories, Story } from "./types";

export const TOUR = {
  /** A tour has this many stops at most, and drops the second bar below this many. */
  most: 6,
  least: 4,
  /** The first bar: at most this share of worlds has the like of anything a story tells. */
  worlds: 0.35,
  /** The second bar: what leads a story goes this far past the best of a typical world. */
  past: 1.25,
  /** What more subjects than this share in one world is a trait of the world, not a story. */
  alike: 5,
  /** What the first, second and third findings weigh in a story's score. */
  weights: [1, 0.5, 0.25],
  /** Two stops this close, in km and in years, tell of the same corner: the later one loses out. */
  km: 600,
  years: 150,
  near: 0.6,
  /** Each stop already chosen for the same kind of subject costs the next one a little. */
  kind: 0.85,
  /** A story of a single year plays the years before it as well. */
  before: 100,
  /** What a page tells of its subject: at most this share of its kind goes as far. */
  subjects: 0.1,
} as const;

const byId = new Map(DETECTORS.map((d) => [d.id, d]));

/** The detector that made `finding`. */
export const detectorOf = (finding: Pick<Finding, "detector">): Detector =>
  byId.get(finding.detector)!;

/** A finding, how far it goes past a typical world's best, and how many here go as far. */
type Weighed = Finding & { past: number; alike: number };

/** Everything the detectors find in a world, each with how rare it is. */
function allFindings(c: Chronicle, baseline: Baseline): Weighed[] {
  return DETECTORS.flatMap((d) => {
    const best = new Map<number, Weighed>();
    let top = 0;
    for (const f of d.find(c)) {
      top = Math.max(top, f.value);
      if (f.value <= (best.get(f.subject.id)?.value ?? 0)) continue;
      const rare = rarity(baseline, d.id, scaled(d, f.value, c.years));
      const about = { detector: d.id, family: d.family, most: false, alike: 1 };
      best.set(f.subject.id, { ...f, ...rare, ...about });
    }
    const list = [...best.values()].sort((a, b) => b.value - a.value);
    list.forEach((f, i) => {
      f.alike = i + 1;
      while (list[f.alike]?.value === f.value) f.alike++;
      f.most = f.value === top && f.alike === 1;
    });
    return list.sort((a, b) => a.subject.id - b.subject.id);
  });
}

/** The provinces a finding is about, the most important first. */
function provincesOf(c: Chronicle, f: Finding): number[] {
  const h = c.history;
  const lands = (realm: number, year: number): number[] => provincesWith(c.owners, realm, year);
  const { kind, id } = f.subject;
  switch (kind) {
    case "settlement":
      return [h.settlements[id]!.province];
    case "realm": {
      const seat = h.settlements[idAt(c.capitals[id]!, f.to)]?.province;
      const all = new Set(seat === undefined ? [] : [seat]);
      for (const year of [f.from, f.to]) for (const p of lands(id, year)) all.add(p);
      return [...all];
    }
    case "people":
      return [...new Set([f.from, f.to].flatMap((y) => provincesWith(c.peoples, id, y)))];
    case "religion":
      return [...new Set([f.from, f.to].flatMap((y) => provincesWith(c.faiths, id, y)))];
    case "war": {
      const w = h.wars[id]!;
      return [...lands(w.attacker, f.from), ...lands(w.defender, f.from)];
    }
    case "epidemic":
      return [...new Set(h.epidemics[id]!.provinces)];
    case "landmark":
      return [h.landmarks[id]!.province];
    case "book":
      return [h.settlements[h.books[id]!.settlement]!.province];
    case "treasure": {
      // Every place it lay in while the story lasts.
      const stays = h.treasures[id]!.stays.filter(
        (s) => s.from <= f.to && (s.until < 0 || s.until >= f.from),
      );
      return [...new Set(stays.map((s) => h.settlements[s.settlement]!.province))];
    }
    case "road":
      return h.roads[id]!.courses[0]!.stops.map((s) => h.settlements[s]!.province);
    case "good": {
      const wars = f.others.flatMap((o) => (o.kind === "war" ? [h.wars[o.id]!] : []));
      if (wars.length > 0) return [...new Set(wars.flatMap((w) => w.goal))];
      return h.sources.filter((s) => s.good === GOODS[id]).flatMap((s) => s.provinces);
    }
    case "volcano":
      return [c.world.provinces.provinceOf[c.world.geography.volcanoes[id]!]!];
    default: {
      // A scholar is told of for books, which were written somewhere.
      const books = f.others.flatMap((o) => (o.kind === "book" ? [h.books[o.id]!] : []));
      if (books.length > 0)
        return [...new Set(books.map((b) => h.settlements[b.settlement]!.province))];
      const realms = f.others.filter((o) => o.kind === "realm");
      const at = (year: number) => [...new Set(realms.flatMap((o) => lands(o.id, year)))];
      const last = at(Math.max(f.from, f.to - 1));
      // They may all be gone by then, as the keepers of an old secret.
      return last.length > 0 ? last : at(f.from);
    }
  }
}

const bits = (share: number, worlds: number): number =>
  -dlog(Math.max(share, 1 / (worlds + 1))) / dlog(2);

/** The stories of `world`: what happened here and hardly anywhere else. */
export function findStories(world: World, baseline: Baseline = BASELINE): Stories {
  const c = chronicleOf(world);
  const findings = allFindings(c, baseline);
  const rarest = (a: Weighed, b: Weighed): number => a.worlds - b.worlds || b.past - a.past;

  const bySubject = new Map<string, Weighed[]>();
  for (const f of findings) {
    if (f.worlds > TOUR.worlds || f.alike > TOUR.alike) continue;
    const key = `${f.subject.kind}:${f.subject.id}`;
    const list = bySubject.get(key);
    if (list === undefined) bySubject.set(key, [f]);
    else list.push(f);
  }

  /** Each subject's story, told for something past the first bar, and the second if `both`. */
  const candidates = (both: boolean): { story: Story; score: number }[] => {
    const out: { story: Story; score: number }[] = [];
    for (const list of bySubject.values()) {
      list.sort(rarest);
      const lead = list.find(
        (f) => detectorOf(f).role === undefined && (!both || f.past >= TOUR.past),
      );
      if (lead === undefined) continue;
      const told = [lead];
      for (const f of list) {
        if (told.length === TOUR.weights.length) break;
        const { role, topic } = detectorOf(f);
        if (role === "page") continue;
        const same = (x: Finding): boolean =>
          x.family === f.family || (topic !== undefined && detectorOf(x).topic === topic);
        if (!told.some(same)) told.push(f);
      }
      const score = told.reduce(
        (s, f, i) => s + TOUR.weights[i]! * bits(f.worlds, baseline.worlds),
        0,
      );
      out.push({
        story: {
          subject: lead.subject,
          findings: told,
          from: lead.from < lead.to ? lead.from : Math.max(0, lead.to - TOUR.before),
          to: lead.to,
          provinces: provincesOf(c, lead),
        },
        score,
      });
    }
    return out;
  };

  /** Whether two stories tell of the same corner of the world, or of each other. */
  const near = (a: Story, b: Story): boolean => {
    const names = (x: Story, y: Story): boolean =>
      x.findings[0]!.others.some((o) => o.kind === y.subject.kind && o.id === y.subject.id);
    if (names(a, b) || names(b, a)) return true;
    const [p, q] = [a.provinces[0], b.provinces[0]];
    if (p === undefined || q === undefined) return false;
    const apart = Math.max(a.from - b.to, b.from - a.to);
    return apart < TOUR.years && kmBetween(world, p, q) < TOUR.km;
  };

  /** The most surprising stories, one for each family and each subject, spread over the world. */
  const pick = (pool: { story: Story; score: number }[]): Story[] => {
    const tour: Story[] = [];
    let left = pool;
    while (tour.length < TOUR.most && left.length > 0) {
      let best = left[0]!;
      for (const x of left) if (x.score > best.score) best = x;
      tour.push(best.story);
      left = left
        .filter((x) => x !== best && x.story.findings[0]!.family !== best.story.findings[0]!.family)
        .map(({ story, score }) => ({
          story,
          score:
            score *
            (near(story, best.story) ? TOUR.near : 1) *
            (story.subject.kind === best.story.subject.kind ? TOUR.kind : 1),
        }));
    }
    return tour;
  };

  let tour = pick(candidates(true));
  if (tour.length < TOUR.least) tour = pick(candidates(false)).slice(0, TOUR.least);
  tour.sort((a, b) => a.to - b.to || a.from - b.from);
  return {
    tour,
    findings: findings.filter((f) => f.subjects <= TOUR.subjects).sort(rarest),
  };
}
