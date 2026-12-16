/**
 * Words a sober chronicle does not use in an event sentence: praise, blame, pity and horror belong
 * to the reader, not to the record. Checked on every sentence of the standard seeds (slow suite).
 */
export const TONE_BLOCKLIST = [
  "glorious",
  "heroic",
  "valiant",
  "mighty",
  "magnificent",
  "legendary",
  "epic",
  "tragic",
  "sadly",
  "fortunately",
  "brutal",
  "savage",
  "barbarian",
  "barbaric",
  "evil",
  "wicked",
  "villain",
  "massacre",
  "atrocity",
  "genocide",
  "horde",
  "terrible",
  "horrible",
  "amazing",
  "incredible",
] as const;

/** Matches any word of `TONE_BLOCKLIST`, whole words only, in any case. */
export const TONE = new RegExp(`\\b(${TONE_BLOCKLIST.join("|")})\\b`, "i");
