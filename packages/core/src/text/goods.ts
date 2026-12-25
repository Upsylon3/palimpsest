import type { Good } from "../history/goods";

/** What each good is and where it comes from, after its name on its page: "Silk is ...". */
export const GOOD_LINES: Readonly<Record<Good, string>> = {
  grain: "what most people eat, from the fields of farmers",
  livestock: "cattle, sheep and goats, from herders and village pastures",
  fish: "caught along the coasts, then dried or salted for the road",
  salt: "won from salt lakes and dry shores, and nobody can keep food without it",
  ore: "dug in the hills, for tools and weapons",
  timber: "cut in the great woods, for houses, ships and fires",
  stone: "cut in the mountains, for walls, temples and bridges",
  furs: "taken by hunters in cold woods and worn by those who can pay for them",
  honey: "gathered with its wax in cool and mild woods, for the tables and the lamps of towns",
  wine: "pressed from grapes that ripen where summers are warm and rain is not too much",
  oil: "pressed from olives, which grow where winters are mild and dry hills lie open to the sun",
  horses: "bred on the grasslands and wanted by every army",
  dyes: "made from the plants of a few warm lands, for the cloth of the rich",
  spices: "dried from the plants of a few hot, wet shores and worth more with every mile",
  incense: "the resin of a few desert trees, burned in temples and at courts",
  ivory: "taken from the great beasts of a few lands until there are none left",
  amber: "washed up on a few cold shores",
  pearls: "brought up by divers from a few warm seas",
  gems: "dug in a few mountain valleys, for crowns, temples and the rich",
  tea: "picked on a few warm, wet hills and drunk in towns far away",
  silver: "dug in the mountains until the mine is empty",
  arms: "forged in a few towns that have ore and wood at hand",
  cloth: "woven in towns from wool and flax, and sold to everybody",
  glass: "blown in a few towns that have sand and wood at hand",
  silk: "woven by those who know the secret of the worms and their thread",
  sugar: "boiled from cane in hot, wet lands, for the towns",
  paper: "made from rags and water, for schools, scribes and merchants",
  porcelain: "fired by those who know the secret of the white clay",
};

export const PLURAL_GOODS: ReadonlySet<Good> = new Set([
  "livestock",
  "furs",
  "horses",
  "dyes",
  "spices",
  "pearls",
  "gems",
  "arms",
]);
