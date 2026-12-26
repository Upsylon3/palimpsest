import type { Detector } from "./define";
import { DISASTERS } from "./disasters";
import { FAITHS } from "./faiths";
import { FATES } from "./fates";
import { TRADE } from "./goods";
import { LEARNING } from "./learning";
import { PEOPLES } from "./peoples";
import { PLACES } from "./places";
import { POWERS } from "./powers";
import { REALMS } from "./realms";
import { RULERS } from "./rulers";
import { TIMES } from "./times";
import { TREASURES } from "./treasures";
import { WARS } from "./wars";
import { WAYS_OF_LIFE } from "./ways";
import { WORKS } from "./works";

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
  ...WAYS_OF_LIFE,
  ...DISASTERS,
  ...POWERS,
  ...LEARNING,
  ...TRADE,
  ...FATES,
  ...TREASURES,
  ...WORKS,
];
