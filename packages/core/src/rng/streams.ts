import { hashString128 } from "../hash";
import { Prng } from "./prng";

export type StreamFactory = (name: string) => Prng;

/**
 * Named, independent random streams for one seed. Each call builds a fresh
 * generator from `seed` and `name` with no caching: asking twice for the same
 * name gives two identical, independent generators. Adding a stream never
 * changes the numbers of another. Seed validation belongs to the world settings.
 */
export function createStreams(seed: string): StreamFactory {
  return (name: string): Prng => new Prng(hashString128(seed + "\u0000" + name));
}
