import { CONTACT, INNOVATIONS } from "../history/innovations";
import { GOOD, GOODS } from "../history/goods";
import { ASK_WORDS } from "./asks";
import { craftWords } from "./crafts";
import { PLURAL_GOODS } from "./goods";
import { QUARRELS } from "../history/feuds";
import { HAVEN_RULES } from "../history/havens";
import { TRAITS } from "../history/traits";
import {
  ASKS,
  SUCCESSION_LAWS,
  type Cause,
  type ConditionCode,
  type Craft,
} from "../history/types";
import { WAYS, waysOfLand } from "../peoples/ways";
import type { World } from "../world/types";
import type { SentencePart } from "./entity";
import { LAW_WORDS, Linker, group, parts, counted, inWords, roughly } from "./parts";
import type { Piece } from "./parts";
import { LIVES_AS } from "./ways";

type Condition = Extract<Cause, { kind: "condition" }>;

/** ", that year" or ", N years before". */
const since = (years: number): string =>
  years <= 0 ? " that year" : ` ${counted(years, "year", "years")} before`;

const believers = (w: Linker, c: Condition): Piece[] =>
  c.realm < 0 ? ["many of the faithful"] : ["people in ", w.link("realm", c.realm, "the realm")];

/** The craft that a cause is about: its value. */
const craftAt = (w: Linker, c: Condition): Craft | undefined =>
  w.world.society.history.crafts[c.value];

const CONDITIONS: Record<ConditionCode, (w: Linker, c: Condition) => Piece[]> = {
  // The value is the relation score in tenths.
  alliance: (w, c) => [
    "relations with ",
    w.link("realm", c.realm, "the realm"),
    c.value < 0
      ? " were hostile"
      : c.value < 10
        ? " had cooled"
        : c.value < 20
          ? " were good"
          : " were warm",
  ],
  // The value is the number of years, of the last ten or so.
  "war-weary": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    c.value >= 10
      ? " had been at war for ten years"
      : ` had been at war in ${inWords(c.value)} of the last ten years`,
  ],
  // The value is the number of cities; a realm is the league they join.
  "common-trade": (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the league"), " kept the roads and harbours of its cities open"]
      : [
          `${inWords(c.value)} cities around `,
          w.link("province", c.province, "the province"),
          " lived by the same trade",
        ],
  "term-over": (w, c) => [
    "the years of ",
    w.person(c.value, "its head"),
    " at the head of ",
    w.link("realm", c.realm, "the league"),
    " were over",
  ],
  "long-peace": (w, c) => [
    w.link("realm", c.realm, "the league"),
    ` had known no war for ${counted(c.value, "year", "years")}`,
  ],
  hegemony: (w, c) => [
    `${c.value} % of the people of `,
    w.link("realm", c.realm, "the league"),
    " lived in ",
    w.link("province", c.province, "its first province"),
  ],
  "other-faith": (w, c) => [w.link("realm", c.realm, "the realm"), " held to ", w.faith(c.value)],
  protection: (w, c) => ["the might of ", w.link("realm", c.realm, "a neighbour"), " loomed"],
  tribute: (w, c) => [
    w.link("realm", c.realm, "the realm"),
    ` owed tribute for ${counted(c.value, "year", "years")}`,
  ],
  debt: (w, c) => ["the treasury of ", w.link("realm", c.realm, "the realm"), " was empty"],
  // The value is the years since the crisis.
  "plague-years": (w, c) => [
    "plague had struck ",
    w.link("province", c.province, "the city's lands"),
    since(c.value),
  ],
  "famine-years": (w, c) => [
    "famine had struck ",
    w.link("province", c.province, "the city's lands"),
    since(c.value),
  ],
  conquest: (w, c) => [
    w.link("province", c.province, "the city's lands"),
    " had been conquered",
    since(c.value),
  ],
  // The value is the share (%) of the province's neighbours or trade that held the faith.
  mission: (w, c) => [
    "preachers came to ",
    w.link("province", c.province, "the province"),
    ` from its neighbours and traders, ${c.value} % of whom held the faith`,
  ],
  // The value is the character whose faith it was.
  "ruler-faith": (w, c) => [
    rulerRole(w, c.realm, c.value),
    w.link("realm", c.realm, "the realm"),
    ", ",
    w.person(c.value, "the ruler"),
    ", held that faith",
  ],
  // A holy war; the value is the attacker's faith, which its pious ruler's preachers carry.
  zeal: (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had a pious ruler who wanted to spread ",
    w.faith(c.value),
  ],
  "distance-from-holy-site": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    ` lay ${group(c.value)} km from the faith's holy site`,
  ],
  // The value is the thing asked, in `ASKS`; no realm where nobody held the holy city.
  "rule-wanted": (w, c) => [...believers(w, c), ` ${ASK_WORDS[ASKS[c.value]!].wanted}`],
  "faith-asks": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    ` held to a faith in which ${ASK_WORDS[ASKS[c.value]!].rule}`,
  ],
  // The province is the land that has it, the value the good's place in `GOODS`.
  "good-wanted": (w, c) => {
    const good = GOODS[c.value]!;
    return [
      w.link("realm", c.realm, "the realm"),
      ` had no ${good} and wanted ${PLURAL_GOODS.has(good) ? "those" : "that"} of `,
      w.link("province", c.province, "its neighbour"),
    ];
  },
  "rule-refused": (w, c) => [...believers(w, c), ` ${ASK_WORDS[ASKS[c.value]!].refused}`],
  "trade-route": (w, c) => [
    c.value === 0
      ? "hardly any of the known world's trade ran through "
      : `trade routes carrying ${c.value} % of the known world's trade ran through `,
    w.link("province", c.province, "the province"),
  ],
  crowding: (w, c) => [
    `about ${roughly(c.value)} people lived crowded together in `,
    w.link("province", c.province, "the province"),
  ],
  "long-rule": (w, c) =>
    c.realm >= 0
      ? [
          w.link("realm", c.realm, "the realm"),
          " had ruled ",
          w.link("province", c.province, "the province"),
          ` for ${counted(c.value, "year", "years")}`,
        ]
      : [
          "the ",
          w.link("people", c.people, "people"),
          " had lived in ",
          w.link("province", c.province, "the province"),
          ` for ${counted(c.value, "year", "years")}`,
        ],
  coast: (w, c) => [
    c.value === 0 ? "none of the provinces of the " : `${c.value} % of the provinces of the `,
    w.link("people", c.people, "people"),
    " lay on the coast",
  ],
  "wars-fought": (w, c) => [
    "the ",
    w.link("people", c.people, "people"),
    c.value === 0
      ? " had fought no wars in 50 years"
      : ` had fought ${counted(c.value, "war", "wars")} in 50 years`,
  ],
  contact: (w, c) =>
    c.value === CONTACT.land
      ? [
          w.link("realm", c.realm, "the realm"),
          " had known it in ",
          w.link("province", c.province, "the province"),
          " before the land changed hands",
        ]
      : c.value === CONTACT.trade
        ? [w.link("realm", c.realm, "the realm"), ", a trading partner, already knew it"]
        : c.value === CONTACT.overlord
          ? [w.link("realm", c.realm, "the realm"), ", its overlord or vassal, already knew it"]
          : [w.link("realm", c.realm, "the realm"), ", a neighbour, already knew it"],
  "suitable-land": (w, c) => {
    const id = INNOVATIONS[c.value]?.id;
    const place = w.link("province", c.province, "the province");
    switch (id) {
      case "heavy-plough":
      case "three-field":
      case "horse-collar":
        return ["farmers worked the land of ", place];
      case "watermill":
        return ["a river ran through ", place, ", where towns stood"];
      case "windmill":
        return ["the wind swept the dry, open country of ", place];
      case "mounted-warfare":
        return ["a warlike people rode the open country of ", place];
      case "gunpowder":
      case "printing-press":
        return ["a city of 10,000 people or more stood in ", place];
      case "treadle-loom":
        return ["there was wool and flax to be had in ", place];
      case "glassblowing":
        return ["there was clean sand, and wood to burn, in ", place];
      case "silk-weaving":
        return ["mulberry trees grew in ", place];
      case "sugar-refining":
        return ["sugar cane grew in ", place];
      case "papermaking":
        return ["a river drove the mills of ", place];
      case "porcelain":
        return ["white clay lay in the hills of ", place];
      case "stone-castle":
      case "bastion":
        return [w.link("realm", c.realm, "the realm"), " had fought a war in the last 50 years"];
      default:
        return ["seafarers kept a port of 5,000 people or more in ", place];
    }
  },
  // Landmarks. The realm of each is the builder's, or the foe's for a border threat.
  "holy-site": (w, c) => [
    w.link("province", c.province, "the province"),
    " held a holy place of ",
    w.faith(c.value),
  ],
  "border-threat": (w, c) => [
    w.link("realm", c.realm, "a foe"),
    c.value > 1
      ? ` and others had attacked ${counted(c.value, "time", "times")} in the last 30 years`
      : " had attacked in the last 30 years",
  ],
  prestige: (w, c) => [w.link("realm", c.realm, "the realm"), " had a ruler who sought glory"],
  "river-crossing": (w, c) => [
    "a trade route crossed the river in ",
    w.link("province", c.province, "the province"),
  ],
  "port-traffic": (w, c) => [
    "ships crowded the port, one of the busiest of the known world, in ",
    w.link("province", c.province, "the province"),
  ],
  "great-reign": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    ` had lost a ruler who reigned ${counted(c.value, "year", "years")}`,
  ],
  // The value is the city's people.
  "rich-city": (w, c) => [
    `about ${roughly(c.value)} people lived in the largest city of `,
    w.link("realm", c.realm, "the realm"),
    ", enough to pay for teachers",
  ],
  // The value is the city's people.
  crowds: (w, c) => [
    `about ${roughly(c.value)} people lived in one city of `,
    w.link("realm", c.realm, "the realm"),
    ", and they wanted games",
  ],
  "dry-wells": (w, c) => [
    w.link("province", c.province, "the province"),
    ` had a city of about ${roughly(c.value)} people, whose wells ran dry in summer`,
  ],
  // The value is the province on the other side.
  portage: (w, c) => [
    "goods were carried over land from the waters of ",
    w.link("province", c.province, "one province"),
    " to those of ",
    w.link("province", c.value, "the next"),
  ],
  // The value is the road.
  "great-road": (w, c) => [
    w.link("road", c.value, "a great road"),
    " led through ",
    w.link("province", c.province, "the province"),
  ],
  // The value is the observatory.
  stargazers: (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had watched the sky for years at ",
    w.link("landmark", c.value, "its observatory"),
  ],
  // The value is the school.
  school: (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had teachers at ",
    w.link("landmark", c.value, "its school"),
  ],
  // The value is the book.
  "learned-from-book": (w, c) => [
    w.link("book", c.value, "a book"),
    " had been copied in ",
    w.link("province", c.province, "the province"),
    ", and explained it",
  ],
  // The value is the craft, the source or the treasure.
  masters: (w, c) => [
    "the masters of ",
    w.link("settlement", w.world.society.history.crafts[c.value]?.settlement ?? -1, "the town"),
    " had never made anything finer",
  ],
  "rich-source": (w, c) => {
    const good = w.world.society.history.sources[c.value]?.good ?? "treasures";
    return [w.link("province", c.province, "the land"), ` still gave ${good}`];
  },
  thieves: (w, c) => [
    "thieves had learned how ",
    w.link("treasure", c.value, "it"),
    " was guarded",
  ],
  "remote-piety": (w, c) => [
    "the faithful sought the hills and forests of ",
    w.link("province", c.province, "the province"),
  ],
  sacked: (w, c) => [
    w.link("realm", c.realm, "an enemy"),
    " sacked ",
    w.link("province", c.province, "the province"),
  ],
  neglect: (w, c) =>
    c.realm >= 0
      ? [
          w.link("realm", c.realm, "its builders"),
          c.value > 0
            ? ` had fallen and no one kept it for ${counted(c.value, "year", "years")}`
            : " had fallen",
        ]
      : [`it had stood in disrepair for ${counted(c.value, "year", "years")}`],
  "timber-houses": (w, c) => [
    "the houses were built of timber from the forests of ",
    w.link("province", c.province, "the province"),
  ],
  "dry-season": (w, c) => [
    "the summer was dry in ",
    w.link("province", c.province, "the province"),
  ],
  "crowded-streets": (_, c) => [
    `about ${roughly(c.value)} people lived crowded together in its streets`,
  ],
  "high-water": (w, c) => ["long rains had swollen ", w.river(c.value)],
  storm: () => ["a storm drove the sea over the shore"],
  "dry-land": (w, c) => [
    "little rain falls in ",
    w.link("province", c.province, "the province"),
    `${c.value >= 500 ? " for so warm a land" : ""}, about ${group(c.value)} mm in a common year`,
  ],
  "cold-land": (w, c) => [
    "the year is cold in ",
    w.link("province", c.province, "the province"),
    `, with a mean of ${String(c.value).replace("-", "−")} °C`,
  ],
  "sinking-plate": (w, c) => [
    w.volcano(c.value),
    " stands where one plate of the earth sinks under another",
  ],
  "restless-ground": (w, c) => [
    "the ground is restless in ",
    w.link("province", c.province, "the province"),
  ],
  "faith-majority": (w, c) => [
    `${c.value} % of the provinces of `,
    w.link("realm", c.realm, "the realm"),
    " held another faith",
  ],
  "succession-claim": (w, c) => [
    w.person(c.value, "its ruler"),
    " claimed the throne of ",
    w.link("realm", c.realm, "the realm"),
  ],
  "ruler-died": (w, c) => [
    w.person(c.value),
    ", ruler of ",
    w.link("realm", c.realm, "the realm"),
    ", had died",
  ],
  // Of an accident: what the ruler was about, the value the ruler or, for a ford, the river.
  hunting: (w, c) => [
    w.person(c.value),
    " was out hunting in ",
    w.link("province", c.province, "the province"),
  ],
  riding: (w, c) => [w.person(c.value), " rode a horse that was hard to hold"],
  ford: (w, c) => [w.river(c.value), " ran high and fast at the ford"],
  "thin-ice": (w, c) => [
    "the ice was thin that winter in ",
    w.link("province", c.province, "the province"),
  ],
  "steep-paths": (w, c) => [
    "the paths over the hills of ",
    w.link("province", c.province, "the province"),
    " are steep",
  ],
  feasting: (w, c) => [w.person(c.value), " kept a full table until late at night"],
  "palace-stairs": () => ["the stairs of the palace were steep and dark"],
  "court-enemies": (w, c) => [w.person(c.value), " had enemies at court"],
  "storm-at-sea": (w, c) => [w.person(c.value), " sailed into a storm"],
  // The value is what the ransom came to, in years of what the realm earned.
  ransom: (w, c) => [
    w.link("realm", c.realm, "the realm"),
    ` paid a ransom of what it earned in ${counted(Math.max(1, c.value), "year", "years")}`,
  ],
  "ransom-land": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had no silver to spare for its ruler",
  ],
  // The value is the years in captivity.
  escape: (_, c) => [
    c.value < 2
      ? "the prisoner found a door unlocked"
      : `the prisoner had watched the guards for ${counted(c.value, "year", "years")}`,
  ],
  "long-captivity": (w, c) => [
    `after ${counted(c.value, "year", "years")} there was nobody left who hoped for a ransom from `,
    w.link("realm", c.realm, "the realm"),
  ],
  // The value is the ruler; the year of the event gives the age.
  "old-age": (w, c) => {
    const born = w.world.society.history.characters.get(c.value)?.born ?? w.year;
    return [w.person(c.value), ` was ${counted(w.year - born, "year", "years")} old`];
  },
  mourning: (w, c) => {
    const died = w.world.society.history.characters.get(c.value)?.died ?? w.year;
    return [
      w.person(c.value),
      ` had died${since(w.year - died)}, and the ruler of `,
      w.link("realm", c.realm, "the realm"),
      " mourned",
    ];
  },
  "no-heir": (w, c) => [w.person(c.value), " left no heir the law could name"],
  law: (w, c) => [
    "the law of ",
    w.link("realm", c.realm, "the realm"),
    " was ",
    LAW_WORDS[SUCCESSION_LAWS[c.value] ?? "agnatic-primogeniture"],
  ],
  "ruler-trait": (w, c) => [
    "the ruler of ",
    w.link("realm", c.realm, "the realm"),
    " was ",
    TRAITS[c.value] ?? "disliked",
  ],
  unrest: (w, c) => ["the provinces of ", w.link("realm", c.realm, "the realm"), " were restless"],
  defeat: (w, c) => [
    w.link("realm", c.realm, "the realm"),
    c.value < 1
      ? " had lost a war that year"
      : ` had lost a war ${counted(c.value, "year", "years")} before`,
  ],
  ambition: (w, c) => [w.person(c.value, "a pretender"), " was ambitious"],
  "royal-marriage": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    c.value === 1
      ? " sought an alliance with a neighbour"
      : " sought a match among the great houses",
  ],
  dowry: (w, c) => [
    w.person(c.value, "a bride"),
    ", a daughter of the ruler of ",
    w.link("realm", c.realm, "the realm"),
    ", brought it as her dowry",
  ],
  inheritance: (w, c) => [
    w.person(c.value, "the heir"),
    " already ruled ",
    w.link("realm", c.realm, "another realm"),
  ],
  surplus: (w, c) => [
    w.link("province", c.province, "a province"),
    " had ",
    GOODS[c.value] ?? "goods",
    " to spare",
  ],
  need: (w, c) => [
    w.link("province", c.province, "a province"),
    " needed ",
    c.value === GOOD.grain ? "food" : (GOODS[c.value] ?? "goods"),
  ],
  "trade-fell": (w, c) => [
    "trade at ",
    w.link("province", c.province, "a province"),
    c.value > 0 ? ` had fallen to ${c.value} % of its height` : " had ceased",
  ],
  // The value is the settlement whose market took over.
  "market-moved": (w, c) => [
    "the merchants of ",
    w.link("province", c.province, "a province"),
    " had gone over to ",
    w.link("settlement", c.value, "a greater market"),
  ],
  "by-way-of": (w, c) => [
    "merchants of ",
    w.link("province", c.province, "a province"),
    " now went by way of ",
    w.link("settlement", c.value, "another market"),
  ],
  // The value is the good.
  "rare-land": (w, c) => [
    "the land of ",
    w.link("province", c.province, "a province"),
    " gave ",
    GOODS[c.value] ?? "goods",
    ", which few lands do",
  ],
  // The value is the good.
  "good-gone": (w, c) => [
    `merchants took no more ${GOODS[c.value] ?? "goods"} along from `,
    w.link("province", c.province, "the province"),
  ],
  "craft-land": (w, c) => [
    w.link("province", c.province, "the province"),
    ` had all it takes to ${craftWords(GOODS[c.value]).work}`,
  ],
  // The value is the craft of another town.
  "craftsmen-came": (w, c) => [
    `${craftWords(craftAt(w, c)?.good).who} came from `,
    w.link("settlement", craftAt(w, c)?.settlement, "another town"),
  ],
  "craftsmen-called": (w, c) => [
    `the ruler had called ${craftWords(craftAt(w, c)?.good).who} there from `,
    w.link("settlement", craftAt(w, c)?.settlement, "another town"),
  ],
  "craftsmen-taken": (w, c) => [
    `the victors took ${craftWords(craftAt(w, c)?.good).who} home with them from `,
    w.link("settlement", craftAt(w, c)?.settlement, "the town"),
  ],
  "craftsmen-fled": (w, c) => [
    `${craftWords(craftAt(w, c)?.good).who} fled there from `,
    w.link("settlement", craftAt(w, c)?.settlement, "the town"),
  ],
  // The value is for how many years they had burned.
  "woods-burned": (w, c) => [
    `in ${counted(c.value, "year", "years")} the furnaces had burned the woods of `,
    w.link("province", c.province, "the province"),
  ],
  undersold: (w, c) => [
    `the ${craftWords(craftAt(w, c)?.good).who} of `,
    w.link("settlement", craftAt(w, c)?.settlement, "a greater town"),
    " sold more for less",
  ],
  // The value is the bride, the realm the one she came from.
  "secret-married": (w, c) => [
    w.link("character", c.value, "the bride"),
    " had seen how it was done in ",
    w.link("realm", c.realm, "the realm"),
    " before she married",
  ],
  "worked-out": (w, c) => [
    `after ${counted(c.value, "year", "years")} there was nothing left in `,
    w.link("province", c.province, "the province"),
  ],
  "war-closed-route": (w, c) => [
    "war on ",
    w.link("realm", c.realm, "a realm"),
    " closed the way through ",
    w.link("province", c.province, "a province"),
  ],
  "trade-ties": (w, c) => [w.link("realm", c.realm, "the realm"), " was bound to it by trade"],
  "partible-law": (w, c) => [
    "the law of ",
    w.link("realm", c.realm, "the realm"),
    " shared a ruler's lands among his sons",
  ],
  "last-of-line": (w, c) => [
    w.person(c.value, "the last of the line"),
    ", the last of the house, had died",
  ],
  "minor-ruler": (w, c) => [
    "the new ruler of ",
    w.link("realm", c.realm, "the realm"),
    c.value < 1 ? " was not yet a year old" : ` was ${counted(c.value, "year", "years")} old`,
  ],
  "fertile-land": (w, c) => [
    "the land of ",
    w.link("province", c.province, "the homeland"),
    " was fertile, feeding about ",
    c.value.toFixed(1),
    " people for each km²",
  ],
  "population-pressure": (w, c) => [
    "the people of ",
    w.link("province", c.province, "the homeland"),
    " had filled ",
    `${Math.round(c.value * 100)} % of what the land could feed`,
  ],
  "sea-crossing": (w, c) => [
    w.link("province", c.province, "the shore"),
    " lay ",
    `${Math.round(c.value)} km`,
    " across the sea from the new land",
  ],
  growth: (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the realm"), " had grown"]
      : ["the population of ", w.link("province", c.province, "the land"), " had grown"],
  decline: (w, c) =>
    c.realm >= 0
      ? [w.link("realm", c.realm, "the realm"), " had lost its strength"]
      : ["the population of ", w.link("province", c.province, "the land"), " had fallen"],
  "bad-harvest": (w, c) => [
    "the harvest failed around ",
    w.link("province", c.province, "the settled lands"),
    `, and about ${group(c.value)} people were lost`,
  ],
  "distance-from-kin": (w, c) => [
    w.link("province", c.province, "the new lands"),
    ` lay about ${group(c.value)} km from the homeland of the `,
    w.link("people", c.people, "people"),
  ],
  "separated-by-sea": (w, c) => [
    w.link("province", c.province, "the new lands"),
    ` had been cut off by the sea from the rest of the `,
    w.link("people", c.people, "people"),
    ` for ${counted(Math.round(c.value), "year", "years")}`,
  ],
  "other-way-of-life": (w, c) => {
    const way = WAYS[waysOfLand(w.world)[c.province] ?? -1];
    return [
      "the settlers around ",
      w.link("province", c.province, "the new lands"),
      ` had lived ${way === undefined ? "another life" : `as ${LIVES_AS[way]}`} for ${counted(Math.round(c.value), "year", "years")}`,
    ];
  },
  // The value is the ruler whom the clans followed.
  "clan-leader": (w, c) => [
    "the clans of the ",
    w.link("people", c.people, "people"),
    " followed ",
    w.person(c.value, "one leader"),
  ],
  // The value is the heir they turned from.
  "clans-part": (w, c) => [
    "the clans of the ",
    w.link("people", c.people, "people"),
    " would not follow ",
    w.person(c.value, "the heir"),
  ],
  plunder: (w, c) => [
    "the ",
    w.link("people", c.people, "raiders"),
    " lived partly by raiding, and ",
    w.link("province", c.province, "the land"),
    " lay within reach",
  ],
  // The province is the one that the ships left, the value the km of sea they crossed.
  "raid-by-sea": (w, c) => [
    "the ",
    w.link("people", c.people, "raiders"),
    " lived partly by raiding, and their ships lay in ",
    w.link("province", c.province, "a harbour"),
    `, ${group(Math.max(1, Math.round(c.value)))} km away`,
  ],
  // The value is the raids by ship in the last 40 years.
  "lives-by-plunder": (w, c) => [
    "its ships had raided the coasts around ",
    w.link("province", c.province, "its harbour"),
    ` ${counted(c.value, "time", "times")} in ${HAVEN_RULES.within} years`,
  ],
  // The value is the years since its last raid.
  "raids-over": (_, c) => [
    c.value < 2 ? "it had no harbour left" : `no ship of it had gone raiding for ${c.value} years`,
  ],
  // The realm is the haven, the province its harbour's.
  piracy: (w, c) => [
    "the ships of ",
    w.link("realm", c.realm, "a raiders' haven"),
    " robbed the merchants who sailed past ",
    w.link("province", c.province, "its harbour"),
  ],
  // The value is all its raids by ship.
  "raiders-nest": (w, c) => [
    "from there the ",
    w.link("people", c.people, "raiders"),
    " of ",
    w.link("realm", c.realm, "the haven"),
    ` had raided the coasts ${counted(c.value, "time", "times")}`,
  ],
  // The value is what they fell out over, an index of `QUARRELS`.
  quarrel: (w, c) => [
    "two clans of the ",
    w.link("people", c.people, "people"),
    ` had fallen out over ${QUARRELS[c.value] ?? "an old insult"}`,
  ],
  // The value is the km of sea between them, 0 when the capital lies inland.
  "rule-over-sea": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " ruled ",
    w.link("province", c.province, "the land"),
    c.value < 1 ? " from across the sea" : ` from across ${group(Math.round(c.value))} km of sea`,
  ],
  kinship: (w, c) => [
    "the ",
    w.link("people", c.people, "people"),
    " of ",
    w.link("province", c.province, "the province"),
    " were also found in ",
    w.link("realm", c.realm, "the realm"),
  ],
  "claim-on-kin": (w, c) => {
    const n = Math.round(c.value);
    const realm = w.link("realm", c.realm, "the rival");
    const province = w.link("province", c.province, "a province");
    const people = w.link("people", c.people, "people");
    if (n === 1) return [realm, " held ", province, ", home of the ", people];
    return [realm, ` held ${inWords(n)} provinces of the `, people, ", among them ", province];
  },
  "border-dispute": (w, c) => [
    w.link("province", c.province, "the border lands"),
    ` shared ${Math.round(c.value)} km of border with `,
    w.link("realm", c.realm, "the neighbour"),
  ],
  "strength-advantage": (w, c) => [
    "the forces of the ",
    w.link("people", c.people, "attacker"),
    ` were about ${c.value.toFixed(1)} times those of `,
    w.link("realm", c.realm, "the defender"),
  ],
  grievance: (w, c) =>
    c.province >= 0
      ? [
          w.link("province", c.province, "the province"),
          " chafed under the rule of ",
          w.link("realm", c.realm, "the realm"),
        ]
      : [
          "the ",
          w.link("people", c.people, "people"),
          " remembered a defeat by ",
          w.link("realm", c.realm, "the realm"),
          ` ${counted(Math.round(c.value), "year", "years")} before`,
        ],
  "foreign-rule": (w, c) => [
    w.link("province", c.province, "the province"),
    ", home of the ",
    w.link("people", c.people, "people"),
    ", was ruled by ",
    w.link("realm", c.realm, "a realm"),
    " of another people",
  ],
  overextension: (w, c) => [
    w.link("province", c.province, "the province"),
    ` lay ${counted(Math.round(c.value), "step", "steps")} from the capital of `,
    w.link("realm", c.realm, "the realm"),
  ],
  "lost-capital": (w, c) => [
    w.link("realm", c.realm, "the realm"),
    " had lost its capital",
    c.province >= 0 ? [" in ", w.link("province", c.province, "its province")] : "",
  ],
};

/**
 * Why an event happened, as a phrase that follows "because": an earlier event is a link to it
 * ("the battle in Year 201"), a condition a sentence about its province, realm and people.
 * Only the entities the cause itself names are linked. The names are those of `year`, or with
 * `beforeEvent` those of the moment just before that event. A settlement or province whose name
 * another place shares is told apart in brackets ("Ashford (in Grogrima)").
 */
export function describeCause(
  world: World,
  cause: Cause,
  year: number,
  beforeEvent?: number,
): SentencePart[] {
  // A cause is followed to its place: a shared place name says which place it is.
  const w = new Linker(world, year, beforeEvent, true);
  if (cause.kind === "event") {
    const link = w.link("event", cause.event, "an earlier event");
    // A conquest is told with its conqueror, so a fall can be read back to who brought it.
    const earlier = world.society.history.events.get(cause.event);
    if (earlier?.type === "province-conquered" && earlier.realms[0] !== undefined) {
      return parts(link, ", by ", w.link("realm", earlier.realms[0], "a realm"));
    }
    return link;
  }
  return parts(...CONDITIONS[cause.code](w, cause));
}

/**
 * Who `character` was to `realm` in the Linker's year, as the words before the realm's name: "the
 * ruler of ", "the wife of the ruler of " (or husband), else "the regent of ".
 */
function rulerRole(w: Linker, realm: number, character: number): string {
  const h = w.world.society.history;
  const year = w.year;
  const ruler = h.reigns.find(
    (r) =>
      r.realm === realm && r.start <= year && (r.end < 0 || r.end >= year) && r.ruler === character,
  );
  if (ruler !== undefined) return "the ruler of ";
  // Before the spouse: a ruler's widow may be the regent in the very year the ruler died.
  const regent = h.reigns.some(
    (r) =>
      r.realm === realm &&
      r.regent === character &&
      r.start <= year &&
      (r.regencyEnd < 0 || r.regencyEnd >= year),
  );
  if (regent) return "the regent of ";
  const wed = h.marriages.some(
    (m) =>
      (m.husband === character || m.wife === character) &&
      m.year <= year &&
      (m.ended < 0 || m.ended >= year) &&
      h.reigns.some(
        (r) =>
          r.realm === realm &&
          r.start <= year &&
          (r.end < 0 || r.end >= year) &&
          r.ruler === (m.husband === character ? m.wife : m.husband),
      ),
  );
  if (!wed) return "the regent of ";
  return h.characters.get(character)?.sex === "female"
    ? "the wife of the ruler of "
    : "the husband of the ruler of ";
}
