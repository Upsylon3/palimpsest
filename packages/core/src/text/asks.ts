import { ASKS, type Ask, type Cause } from "../history/types";

/** Everything the texts say about one thing that a faith asks. */
export interface AskWords {
  /** In a list of what a faith asks. */
  listed: string;
  /** What people quarrel over. */
  over: string;
  /** What a faith that asks it teaches, and what one says that has given it up. */
  rule: string;
  free: string;
  /** What people did who wanted it, and who would not have it. */
  wanted: string;
  refused: string;
}

const RITE = "what to do with the dead";

export const ASK_WORDS: Readonly<Record<Ask, AskWords>> = {
  "no-wine": {
    listed: "no wine",
    over: "wine",
    rule: "nobody was to drink wine",
    free: "wine was allowed again",
    wanted: "wanted wine forbidden",
    refused: "would not give up their wine",
  },
  "no-meat": {
    listed: "no meat",
    over: "the eating of meat",
    rule: "nobody was to eat meat",
    free: "meat was allowed again",
    wanted: "wanted the eating of meat forbidden",
    refused: "would not give up meat",
  },
  incense: {
    listed: "incense at prayers",
    over: "the incense at prayers",
    rule: "incense was to burn at every prayer",
    free: "prayers needed no incense any more",
    wanted: "wanted incense at every prayer",
    refused: "would not pay for so much incense",
  },
  burned: {
    listed: "fire for the dead",
    over: RITE,
    rule: "the dead were to be burned",
    free: "the dead did not have to be burned any more",
    wanted: "wanted the dead burned",
    refused: "would not burn their dead",
  },
  birds: {
    listed: "the dead left to the birds",
    over: RITE,
    rule: "the dead were to be left to the birds",
    free: "the dead did not have to be left to the birds any more",
    wanted: "wanted the dead left to the birds",
    refused: "would not leave their dead to the birds",
  },
  mounds: {
    listed: "mounds over the dead",
    over: RITE,
    rule: "mounds were to be raised over the dead",
    free: "no mounds had to be raised over the dead any more",
    wanted: "wanted mounds raised over the dead",
    refused: "would not raise mounds over their dead",
  },
  "no-images": {
    listed: "no images of gods or rulers",
    over: "images of gods and rulers",
    rule: "nobody was to make images of gods or rulers",
    free: "images of gods and rulers were allowed again",
    wanted: "wanted all images of gods and rulers gone",
    refused: "would not give up the images of their gods and rulers",
  },
  reading: {
    listed: "that everybody learns to read",
    over: "who should learn to read",
    rule: "everybody was to learn to read",
    free: "nobody had to learn to read any more",
    wanted: "wanted everybody to learn to read",
    refused: "would not have everybody learn to read",
  },
  journey: {
    listed: "a journey to the holy city",
    over: "the journey to the holy city",
    rule: "everybody was to go to the holy city once in their life",
    free: "nobody had to go to the holy city any more",
    wanted: "wanted everybody to go to the holy city once in their life",
    refused: "would not go so far to the holy city",
  },
};

/** What a schism or a council was about, by its causes, null where nobody recorded it. */
export function quarrelOf(causes: readonly Cause[]): { over: string; ruling: string } | null {
  for (const c of causes) {
    if (c.kind !== "condition") continue;
    if (c.code !== "rule-wanted" && c.code !== "rule-refused") continue;
    const words = ASK_WORDS[ASKS[c.value]!];
    return { over: words.over, ruling: c.code === "rule-wanted" ? words.rule : words.free };
  }
  return null;
}
