/**
 * The meanings every language has a word for. Names are built from these.
 *
 * Tags, so the name and text code can pick concepts by what they describe:
 * - `water`: rivers, lakes, seas and other wet places (nouns)
 * - `landform`: shapes of the ground (nouns)
 * - `plant`: trees and other growing things (nouns)
 * - `animal`: creatures (nouns)
 * - `people`: words for a group of people (nouns)
 * - `place`: things people build or settle: fort, hall, home, hearth (nouns)
 * - `ruler`: those who rule (nouns)
 * - `divine`: what a religion reveres (nouns)
 * - `holy`: places of worship (nouns)
 * - `colour`: colours and metals (adjectives)
 * - `quality`: size, age, feel and character (adjectives)
 * - `direction`: compass and distance words (adjectives)
 */
export interface Concept {
  id: string;
  /** The English word shown in a name's gloss. */
  gloss: string;
  kind: "noun" | "adjective";
  tags: string[];
}

const nouns = (tag: string, ids: string): Concept[] =>
  ids.split(" ").map((id) => ({ id, gloss: id, kind: "noun", tags: tag.split(" ") }));
const adjectives = (tag: string, ids: string): Concept[] =>
  ids.split(" ").map((id) => ({ id, gloss: id, kind: "adjective", tags: [tag] }));

/**
 * The concepts whose roots come from a language's own stream, in the order it draws them.
 * Append-only and closed: a concept added here would shift every later draw of the stream, the
 * next languages' included, and reshuffle every lexicon.
 */
// prettier-ignore
const MAIN: readonly Concept[] = [
  ...nouns("water", "ford river harbour bay lake sea spring marsh stream pool brook falls shore fen tide"),
  ...nouns("water landform", "island coast"),
  ...nouns("landform", "stone hill mountain valley plain ridge cliff cape peak dale moor heath cave land field meadow"),
  ...nouns("plant landform", "wood"),
  ...nouns("plant", "oak ash elm pine birch willow thorn reed fern briar yew"),
  ...nouns("animal", "wolf bear deer hawk crow fox boar eel salmon swan raven stag horse sheep hound heron owl seal"),
  ...nouns("people", "folk kin clan tribe kindred host band"),
  ...nouns("place", "home hearth fort town hall well bridge village mill gate tower market crossing hold stead"),
  ...adjectives("colour", "white black red green grey golden blue brown yellow pale dark silver"),
  ...adjectives("quality", "high low old new great little deep long fair swift still cold warm bright broad narrow sacred lost wild hidden lonely bitter sweet"),
  ...adjectives("direction", "north south east west far near"),
  // Added later, so at the end.
  ...nouns("ruler", "king"),
  ...adjectives("colour", "iron"),
];

/**
 * Concepts added since, whose roots come from a side stream forked after the main draws
 * (`Prng.fork`): adding one leaves every other root of every language as it was. Append-only.
 */
// prettier-ignore
const LATER: readonly Concept[] = [
  ...nouns("divine", "sun moon sky star fire storm god spirit light way law mercy"),
  ...nouns("holy", "temple shrine"),
];

/** Every concept: the main ones, then the later ones (from index `LATER_FROM`). */
export const CONCEPTS: readonly Concept[] = [...MAIN, ...LATER];

/** The index of the first concept whose root comes from the side stream. */
export const LATER_FROM = MAIN.length;

const BY_ID: ReadonlyMap<string, Concept> = new Map(CONCEPTS.map((c) => [c.id, c]));

/** The concept with this id; throws if there is none. */
export function conceptById(id: string): Concept {
  const c = BY_ID.get(id);
  if (c === undefined) throw new Error(`unknown concept "${id}"`);
  return c;
}

/** The concepts of one kind that carry at least one of the tags. */
export function conceptsOf(kind: Concept["kind"], tags: readonly string[]): Concept[] {
  return CONCEPTS.filter((c) => c.kind === kind && c.tags.some((t) => tags.includes(t)));
}
