import type { Way } from "../peoples/ways";

/** What people are called for how they live: "had lived as herders for 175 years". */
export const LIVES_AS: Readonly<Record<Way, string>> = {
  farming: "farmers",
  herding: "herders",
  fishing: "seafarers",
  hills: "hill people",
  forest: "hunters of the forest",
};
