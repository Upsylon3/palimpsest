import type { History, Marriage, Reign } from "@palimpsest/core";

/**
 * The family links of a history, read once: children, marriages and regencies by character, and the
 * members of each house.
 */
interface Family {
  children: Map<number, number[]>;
  marriages: Map<number, Marriage[]>;
  regencies: Map<number, Reign[]>;
  houses: Map<number, number[]>;
}

const families = new WeakMap<History, Family>();

function push<T>(map: Map<number, T[]>, key: number, value: T): void {
  const list = map.get(key);
  if (list === undefined) map.set(key, [value]);
  else list.push(value);
}

function familyOf(h: History): Family {
  let family = families.get(h);
  if (family !== undefined) return family;
  family = { children: new Map(), marriages: new Map(), regencies: new Map(), houses: new Map() };
  // Characters are numbered in order of entry, not of birth.
  const byBirth = [...h.characters].sort((a, b) => a.born - b.born || a.id - b.id);
  for (const c of byBirth) {
    if (c.father >= 0) push(family.children, c.father, c.id);
    if (c.mother >= 0 && c.mother !== c.father) push(family.children, c.mother, c.id);
    if (c.dynasty >= 0) push(family.houses, c.dynasty, c.id);
  }
  for (const m of h.marriages) {
    push(family.marriages, m.husband, m);
    push(family.marriages, m.wife, m);
  }
  for (const r of h.reigns) if (r.regent >= 0) push(family.regencies, r.regent, r);
  families.set(h, family);
  return family;
}

/** A character's children, eldest first. */
export function childrenOf(h: History, id: number): readonly number[] {
  return familyOf(h).children.get(id) ?? [];
}

/** Everybody of a house, eldest first. */
export function membersOf(h: History, house: number): readonly number[] {
  return familyOf(h).houses.get(house) ?? [];
}

/** A character's marriages, in the order they were made. */
export function marriagesOf(h: History, id: number): readonly Marriage[] {
  return familyOf(h).marriages.get(id) ?? [];
}

/** The other partner of a marriage. */
export function spouseIn(m: Marriage, id: number): number {
  return m.husband === id ? m.wife : m.husband;
}

/** The reigns a character was regent in, for a ruler who came to the throne a minor. */
export function regenciesOf(h: History, id: number): readonly Reign[] {
  return familyOf(h).regencies.get(id) ?? [];
}

/** How far a family tree reaches: five generations, from two above its focus. */
export const TREE_GENERATIONS = 5;
export const TREE_ABOVE = 2;

/** One person of a family tree and the children it shows under them. */
export interface TreeNode {
  id: number;
  children: TreeNode[];
}

/** A family tree: its root, and the people whose children it shows at first. */
export interface FamilyTreeData {
  root: TreeNode;
  open: ReadonlySet<number>;
}

/**
 * Whether a child belongs in a tree of `house` (-1: any): a member of the house, or the founder of
 * one of its cadet branches (shown, not followed, since their children are of the branch).
 */
function inHouse(h: History, child: number, house: number): boolean {
  if (house < 0) return true;
  const c = h.characters.get(child)!;
  if (c.dynasty === house) return true;
  const branch = h.dynasties[c.dynasty];
  return branch !== undefined && branch.parent === house && branch.founder === child;
}

/** The parent a tree goes up through: the father when known, else the mother, within `house`. */
function parentInLine(h: History, id: number, house: number): number {
  const c = h.characters.get(id)!;
  for (const p of [c.father, c.mother]) {
    if (p >= 0 && (house < 0 || h.characters.get(p)!.dynasty === house)) return p;
  }
  return -1;
}

/**
 * The family tree around `focus`: from its ancestor two generations up (as far as known, and
 * within `house` when it is not -1) down through five generations, each child once (under the
 * first parent reached). It opens at first the line from the root to the focus and everything
 * below the focus; with `openAll`, every person.
 */
export function familyTree(h: History, focus: number, house = -1, openAll = false): FamilyTreeData {
  const line = [focus];
  while (line.length <= TREE_ABOVE) {
    const up = parentInLine(h, line[0]!, house);
    if (up < 0) break;
    line.unshift(up);
  }
  const placed = new Set<number>();
  const open = new Set<number>();
  const onLine = new Set(line.slice(0, -1));
  const build = (id: number, generation: number, belowFocus: boolean): TreeNode => {
    placed.add(id);
    const node: TreeNode = { id, children: [] };
    // A cadet branch's founder ends the house's tree.
    const follows = house < 0 || h.characters.get(id)!.dynasty === house;
    if (generation + 1 < TREE_GENERATIONS && follows) {
      for (const child of childrenOf(h, id)) {
        if (placed.has(child) || !inHouse(h, child, house)) continue;
        node.children.push(build(child, generation + 1, belowFocus || id === focus));
      }
    }
    if (node.children.length > 0 && (openAll || belowFocus || id === focus || onLine.has(id))) {
      open.add(id);
    }
    return node;
  };
  return { root: build(line[0]!, 0, false), open };
}
