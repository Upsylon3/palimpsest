import type { Detector } from "./define";
import { FAITHS } from "./faiths";
import { PEOPLES } from "./peoples";
import { PLACES } from "./places";
import { REALMS } from "./realms";
import { RULERS } from "./rulers";
import { TIMES } from "./times";
import { WARS } from "./wars";

export type { Detector } from "./define";

/** Every rule that looks for something unusual. */
export const DETECTORS: readonly Detector[] = [
  ...PLACES,
  ...REALMS,
  ...WARS,
  ...RULERS,
  ...PEOPLES,
  ...FAITHS,
  ...TIMES,
];
