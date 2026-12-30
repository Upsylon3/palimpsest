import { ASK_WORDS, quarrelOf } from "./asks";
import { bandAt } from "../history/culture";
import { GOOD, type Good } from "../history/goods";
import { craftWords, type CraftWords } from "./crafts";
import { INNOVATIONS } from "../history/innovations";
import { landGives } from "../history/prizes";
import { roadCourse } from "../history/roads";
import {
  GOVERNMENT,
  SUCCESSION_LAWS,
  type ConditionCode,
  type CultureTrait,
  type EventType,
  type HistoryEvent,
  type QuarterKind,
  type WallKind,
  type Reign,
  type Treasure,
} from "../history/types";
import type { Way } from "../peoples/ways";
import { capitalise } from "./capitalise";
import { formPhrase, governmentAt } from "./entity";
import { counted, inWords, joinList, nth, roughly, say, years } from "./parts";
import { CRAFTSMEN } from "./places";
import { treasureWord } from "./treasures";
import type { Piece } from "./parts";
import { pluralLandmark, type Writer } from "./writer";

/** One way to word a kind of event, null when it needs something the event lacks. */
export type Wording = (w: Writer) => Piece[] | null;

/** The government effect of an event: the form its realm took. */
function formTaken(e: HistoryEvent): number | undefined {
  for (const effect of e.effects) if (effect.kind === "government") return effect.form;
  return undefined;
}

/** Whether an event came of a horde that fell apart when its ruler died. */
const clansPart = (w: Writer): boolean =>
  w.e.causes.some((c) => c.kind === "condition" && c.code === "clans-part");

/** Whether a share of a divided realm went to a son of its late ruler, by its law. */
const youngerSon = (w: Writer): boolean => !clansPart(w);

/** Whether the place that was sacked was the harbour of a raiders' haven. */
const ofRaiders = (w: Writer): boolean =>
  w.e.causes.some((c) => c.kind === "condition" && c.code === "raiders-nest");

/** Whether the first cause of an event is a raid. */
const afterRaid = (w: Writer): boolean => {
  const cause = w.e.causes[0];
  return (
    cause?.kind === "event" && w.world.society.history.events.get(cause.event)?.type === "raid"
  );
};

/** Whether an event's first realm is a temple state, whose head serves for life. */
const headForLife = (w: Writer): boolean =>
  governmentAt(w.world.society.history, w.e.realms[0] ?? -1, w.e.year) === GOVERNMENT.temple;

/** Who chooses the head of an event's first realm: "The priests of". */
const chosenBy = (w: Writer): string => (headForLife(w) ? "The priests of" : "The council of");

/** What a `government-changed` event did, after the realm's name: " became a kingdom". */
function becoming(e: HistoryEvent): string {
  const form = formTaken(e);
  return form === undefined ? " changed its government" : ` became ${formPhrase(form)}`;
}

const OUTCOME: Record<string, string> = {
  attacker: "a victory for the attacker",
  defender: "a victory for the defender",
  "white-peace": "a white peace",
};

const inPlace = (w: Writer): Piece[] => [w.settlement(0), ", in ", w.place()];

/** What the faith of an event first asked of its people, null in worlds that did not record it. */
function taughtIn(w: Writer): string | null {
  const faith = w.world.society.history.religions[w.e.subjects[0]?.id ?? -1];
  const first = faith?.asks.find((t) => t.from === w.e.year);
  return first === undefined ? null : ASK_WORDS[first.ask].rule;
}

/** Sentences that name what a new faith asks. */
const taught = (...told: ((w: Writer, rule: string) => Piece[])[]): Wording[] =>
  told.map((tell) => (w) => {
    const rule = taughtIn(w);
    return rule === null ? null : tell(w, rule);
  });

/** Sentences that name what people of a faith fell out over. */
const quarrel = (
  ...told: ((w: Writer, what: { over: string; ruling: string }) => Piece[])[]
): Wording[] =>
  told.map((tell) => (w) => {
    const what = quarrelOf(w.e.causes);
    return what === null ? null : tell(w, what);
  });

/**
 * The authored wordings of each kind of event: about six for the commonest kinds, two or three for
 * the rarest. A wording writes the sentence without its final full stop, linking only the event's
 * own place, participants and causes, and stating only what the record holds. One that needs
 * something the event may lack gives null without it, and another tells the event; the first two of
 * each kind always can.
 */
export const WORDINGS: Record<EventType, readonly Wording[]> = {
  "people-founded": [
    (w) => say`${w.people(0)} first appeared in ${w.place()}`,
    (w) => say`${w.people(0)} lived in ${w.place()} from the start`,
    (w) => say`${w.place()} became the first home of ${w.people(0)}`,
  ],
  // Provinces: the one settled, then the one the settlers left.
  "province-settled": [
    (w) => say`Settlers of ${w.people(0)} left ${w.province(1)} and settled ${w.place()}`,
    (w) => say`${w.place()} was settled by ${w.people(0)}, who came from ${w.province(1)}`,
    (w) => say`Colonists from ${w.province(1)} made a new home for ${w.people(0)} in ${w.place()}`,
    (w) => say`${w.people(0)} spread from ${w.province(1)} to ${w.place()}`,
    (w) => say`From ${w.province(1)}, ${w.people(0)} moved on into ${w.place()}`,
  ],
  "settlement-founded": [
    (w) => say`${w.people(0)} founded ${w.settlement(0)} in ${w.place()}`,
    (w) => say`${w.settlement(0)} was founded in ${w.place()} by ${w.people(0)}`,
    (w) => say`In ${w.place()}, ${w.people(0)} built the settlement of ${w.settlement(0)}`,
    (w) => say`${w.settlement(0)} in ${w.place()} began as a settlement of ${w.people(0)}`,
    (w) => say`A new settlement of ${w.people(0)} rose in ${w.place()}: ${w.settlement(0)}`,
    (w) =>
      say`${w.people(0)} of ${w.place()} founded ${w.settlement(0)}, whose name means '${w.meaning(0)}'`,
    (w) =>
      say`${w.people(0)} founded ${w.settlement(0)}, '${w.meaning(0)}' in their tongue, in ${w.place()}`,
  ],
  "settlement-grew": [
    (w) =>
      say`${w.settlement(0)} in ${w.place()}, a settlement of ${w.people(0)}, grew into a ${w.size()}`,
    (w) =>
      say`Growing in numbers, ${w.settlement(0)} in ${w.place()} became a ${w.size()} of ${w.people(0)}`,
    (w) => say`${w.people(0)} of ${w.place()} now had a ${w.size()} at ${w.settlement(0)}`,
    (w) => say`${w.settlement(0)}, home to ${w.people(0)} in ${w.place()}, became a ${w.size()}`,
    (w) =>
      say`Enough of ${w.people(0)} lived at ${w.settlement(0)} in ${w.place()} to make it a ${w.size()}`,
    (w) =>
      say`A ${w.size(-1)} until then, ${w.settlement(0)} in ${w.place()} was now a ${w.size()} of ${w.people(0)}`,
    (w) => say`In ${w.place()}, ${w.people(0)} saw ${w.settlement(0)} grow into a ${w.size()}`,
  ],
  "settlement-declined": [
    (w) =>
      say`${w.settlement(0)} in ${w.place()}, a settlement of ${w.people(0)}, shrank to a ${w.size()}`,
    (w) =>
      say`Fewer people lived in ${w.settlement(0)} in ${w.place()}, and it fell back to a ${w.size()} of ${w.people(0)}`,
    (w) =>
      say`${w.people(0)} of ${w.place()} had no more than a ${w.size()} left at ${w.settlement(0)}`,
    (w) =>
      say`${w.settlement(0)}, home to ${w.people(0)} in ${w.place()}, was a ${w.size()} once more`,
    (w) =>
      say`Too few of ${w.people(0)} lived at ${w.settlement(0)} in ${w.place()} for more than a ${w.size()}`,
  ],
  "settlement-abandoned": [
    (w) => say`${w.settlement(0)} in ${w.place()}, a settlement of ${w.people(0)}, was abandoned`,
    (w) =>
      say`The people left ${w.settlement(0)} in ${w.place()}, a settlement of ${w.people(0)}, and it stood empty`,
    (w) => say`The last of ${w.people(0)} left ${w.settlement(0)} in ${w.place()}`,
  ],
  famine: [
    (w) => say`Famine struck ${w.provinces()}, and ${w.peopleList()} lost people to hunger`,
    (w) => say`The harvest failed in ${w.provinces()}, where ${w.peopleList()} lived`,
    (w) => say`${w.peopleList()} of ${w.provinces()} went hungry in a famine`,
    (w) => say`There was famine in ${w.provinces()}, among ${w.peopleList()}`,
  ],
  // Provinces: all that went dry; the effect: for how long, and the people it cost.
  drought: [
    (w) => {
      const { time, lost } = hungerOf(w);
      return say`The rains failed in ${w.provinces()} for ${time}, and ${w.peopleList()} lost about ${lost} people`;
    },
    (w) =>
      say`For ${hungerOf(w).time}, hardly any rain fell in ${w.provinces()}, where ${w.peopleList()} lived`,
    (w) =>
      say`A drought of ${hungerOf(w).time} dried up the wells of ${w.provinces()} and drove many of ${w.peopleList()} from their homes`,
    (w) =>
      allHerd(w)
        ? say`The grass withered in ${w.provinces()} for ${hungerOf(w).time}, and the herds of ${w.peopleList()} starved`
        : null,
  ],
  "great-winter": [
    (w) =>
      say`A great winter lay on ${w.provinces()}, and about ${hungerOf(w).lost} of ${w.peopleList()} did not live to see the spring`,
    (w) =>
      say`In ${w.provinces()}, where ${w.peopleList()} lived, the snow lay until the summer and the seed was lost`,
    (w) =>
      say`The cold of a great winter killed about ${hungerOf(w).lost} people in ${w.provinces()}, among ${w.peopleList()}`,
    (w) =>
      allHerd(w)
        ? say`In a great winter, the herds of ${w.peopleList()} froze to death in ${w.provinces()}`
        : null,
  ],
  "people-split": [
    (w) =>
      say`In ${w.provinces()}, ${w.people(1)} broke away from ${w.people(0)} and became a people of their own${
        lastOfPeople(w) ? ", and nobody was left to call themselves by the old name" : ""
      }`,
    (w) =>
      say`${w.people(1)} of ${w.provinces()} parted from ${w.people(0)} and took a speech of their own${
        lastOfPeople(w) ? ". The older people was heard of no more" : ""
      }`,
    (w) => say`${w.people(0)} divided: ${w.provinces()} went with ${w.people(1)}`,
  ],
  "realm-founded": [
    (w) =>
      say`${w.realm(0)} was founded by ${w.people(0)}, with its capital at ${w.settlement(0)} in ${w.place()}${w.others(", and held ")}`,
    (w) =>
      say`${w.people(0)} formed ${w.realm(0)} over ${w.provinces()}, ruling from ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`At ${w.settlement(0)} in ${w.place()}, ${w.people(0)} proclaimed ${w.realm(0)}${w.others(", which began with ")}`,
  ],
  "province-joined": [
    (w) => say`${w.place()}, home of ${w.people(0)}, joined ${w.realm(0)}`,
    (w) => say`${w.realm(0)} took in ${w.place()}, where ${w.people(0)} lived`,
    (w) => say`${w.people(0)} of ${w.place()} came under ${w.realm(0)}`,
    (w) => say`${w.realm(0)} grew to include ${w.place()} and ${w.people(0)} who lived there`,
    (w) => say`${w.people(0)} of ${w.place()} accepted the rule of ${w.realm(0)}`,
  ],
  "government-changed": [
    (w) =>
      say`${w.realm(0)}${w.ofPeople(0, ", the realm of ")}${becoming(w.e)}, ruled from ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`Under ${w.realmPeople(0)}, ${w.realm(0)}${becoming(w.e)} and ruled from ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`At its capital, ${w.settlement(0)} in ${w.place()}, ${w.realm(0)}${w.ofPeople(0, ", the realm of ")}${becoming(w.e)}`,
    (w) =>
      formTaken(w.e) !== GOVERNMENT.horde
        ? null
        : say`The clans of ${w.realmPeople(0)} gathered at ${w.settlement(0)} in ${w.place()}, and ${w.realm(0)}${becoming(w.e)}`,
    (w) =>
      formTaken(w.e) !== GOVERNMENT.horde
        ? null
        : say`${w.realmPeople(0)} came together under one leader at ${w.settlement(0)} in ${w.place()}, and ${w.realm(0)}${becoming(w.e)}`,
    (w) =>
      formTaken(w.e) !== GOVERNMENT.haven
        ? null
        : say`${w.realmPeople(0)} of ${w.settlement(0)} in ${w.place()} gave themselves up to plunder, and ${w.realm(0)}${becoming(w.e)}`,
    (w) =>
      formTaken(w.e) !== GOVERNMENT.haven
        ? null
        : say`Raiders gathered at ${w.settlement(0)} in ${w.place()} to share in what the ships of ${w.realmPeople(0)} brought home, and ${w.realm(0)}${becoming(w.e)}`,
    (w) =>
      clansPart(w)
        ? say`The clans of ${w.realmPeople(0)} went their own ways, and ${w.realm(0)}${becoming(w.e)}, ruled from ${w.settlement(0)} in ${w.place()}`
        : null,
  ],
  "capital-moved": [
    (w) =>
      say`${w.realm(0)}${w.ofPeople(0, ", the realm of ")} moved its capital to ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`The seat of ${w.realm(0)}${w.ofPeople(0, ", the realm of ")} passed to ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`${w.settlement(0)} in ${w.place()} became the capital of ${w.realm(0)}${w.ofPeople(0, ", the realm of ", false)}`,
  ],
  "war-declared": [
    (w) =>
      say`${w.realm(0)} went to war with ${w.realm(1)}${w.aim()}, and ${w.warShort(0)} began${w.front()}`,
    (w) =>
      say`${w.realm(0)} declared war on ${w.realm(1)}${w.aim()}, opening ${w.warShort(0)}${w.front()}`,
    (w) =>
      w.overLand()
        ? say`Over ${w.goal()}, ${w.realm(0)} moved against ${w.realm(1)}, and ${w.warShort(0)} began${w.front()}`
        : null,
    (w) =>
      w.overLand()
        ? say`${w.realm(0)} set out to take ${w.goal()} from ${w.realm(1)}, and ${w.warShort(0)} began${w.front()}`
        : null,
    (w) =>
      say`${w.realm(0)} sent its armies against ${w.realm(1)}${w.aim()}, and ${w.warShort(0)} began${w.front()}`,
  ],
  // Realms: the winner, then the loser; peoples: theirs; subjects: their commanders.
  battle: [
    (w) =>
      say`${w.realm(0)} defeated ${w.realm(1)} in battle at ${w.place()}${w.amongPeoples()}, in ${w.warFor(0)}`,
    (w) =>
      say`Battle was joined at ${w.place()}${w.amongPeoples()}, and ${w.realm(0)} held the field against ${w.realm(1)} in ${w.warFor(0)}`,
    (w) =>
      say`The armies of ${w.peopleList()} met at ${w.place()}, where ${w.realm(0)} prevailed over ${w.realm(1)} in ${w.warFor(0)}`,
    (w) =>
      w.e.subjects.length < 2
        ? null
        : say`Led by ${w.commander(0)}, ${w.realm(0)} beat ${w.realm(1)} under ${w.commander(1)} at ${w.place()}${w.amongPeoples()}, in ${w.warFor(0)}`,
    (w) =>
      say`At ${w.place()}${w.amongPeoples()}, ${w.realm(0)} won a battle against ${w.realm(1)} in ${w.warFor(0)}`,
    (w) =>
      say`${w.realm(1)} lost a battle to ${w.realm(0)} at ${w.place()}${w.amongPeoples()}, in ${w.warFor(0)}`,
  ],
  // Realms: the attacker, then the defender, or the one of them that is left.
  peace: [
    (w) =>
      w.e.realms.length === 1
        ? say`${w.realm(0)}${w.ofPeople(0, ", a realm of ")} had no rival left when peace ended ${w.warShort(0, true)} over ${w.place()}, with ${outcomeOf(w)}: the other side had fallen`
        : say`${w.realmList()}, realms of ${w.peopleList()}, laid down their arms and ended ${w.warShort(0, true)} over ${w.place()}, with ${outcomeOf(w)}`,
    (w) =>
      w.e.realms.length === 1
        ? say`With the other side gone, ${w.realm(0)}${w.ofPeople(0, ", a realm of ")} made peace over ${w.place()} after ${w.warShort(0, true)}, which ended in ${outcomeOf(w)}`
        : say`${w.realmList()}, realms of ${w.peopleList()}, made peace over ${w.place()} after ${w.warShort(0, true)}, which ended in ${outcomeOf(w)}`,
    (w) => {
      const won = winnerOf(w);
      return won < 0
        ? null
        : say`${w.realmList()}, realms of ${w.peopleList()}, made peace over ${w.place()} after ${w.warShort(0, true)}, which the ${won === 0 ? "former" : "latter"} had won`;
    },
    (w) => {
      const won = winnerOf(w);
      return won < 0
        ? null
        : say`${w.realm(won)} won ${w.warShort(0, true)} over ${w.place()} against ${w.realm(1 - won)}, and the two realms of ${w.peopleList()} made peace`;
    },
  ],
  // Realms: the taker, then the loser.
  "province-conquered": [
    (w) =>
      say`${w.realm(0)} took ${w.place()} from ${w.realm(1)} in ${w.warFor(0)}, and ${w.peopleList()} came under its rule`,
    (w) =>
      say`${w.place()}, where ${w.peopleList()} lived, passed from ${w.realm(1)} to ${w.realm(0)} in ${w.warFor(0)}`,
    (w) =>
      say`${w.realm(0)} conquered ${w.place()} from ${w.realm(1)} in ${w.warFor(0)}; ${w.peopleList()} there gained new rulers`,
    (w) =>
      say`${w.place()} fell to ${w.realm(0)} in ${w.warFor(0)}, and ${w.realm(1)} lost ${w.peopleList()} who lived there`,
    (w) =>
      say`${w.realm(1)} lost ${w.place()}, home of ${w.peopleList()}, to ${w.realm(0)} in ${w.warFor(0)}`,
    (w) =>
      hasPrize(w)
        ? say`${w.realm(0)} had what it came for when ${w.warShort(0)} ended: ${w.realm(1)} lost ${w.place()} and its ${w.prize()!}, and ${w.peopleList()} there gained new rulers`
        : null,
    (w) =>
      hasPrize(w)
        ? say`${w.place()} and its ${w.prize()!} passed from ${w.realm(1)} to ${w.realm(0)} at the end of ${w.warShort(0)}, and with them ${w.peopleList()} who lived there`
        : null,
  ],
  revolt: [
    (w) => say`${w.peopleList()} of ${w.provinces()} rose against ${w.realm(0)}${startOf(w)}`,
    (w) => say`Revolt broke out against ${w.realm(0)} in ${w.provinces()}, among ${w.peopleList()}`,
    (w) =>
      say`In ${w.provinces()}, ${w.peopleList()} refused the rule of ${w.realm(0)} and rose up`,
  ],
  // Subjects: the new ruler, the late ruler, then the regent if there is one.
  succession: [
    (w) =>
      succeeding(w, 0, {
        chosen: () =>
          say`In ${w.place()}, ${w.ruler(1)} ${w.died(1)} with no heir by law, and ${w.heir()} was chosen to rule ${w.realm(0)}`,
        elected: () =>
          say`In ${w.place()}, ${w.ruler(1)} ${w.died(1)} and ${w.heir()} was elected to rule ${w.realm(0)}`,
        born: () =>
          say`In ${w.place()}, ${w.ruler(1)} ${w.died(1)} and ${w.heir()} succeeded to ${w.realm(0)}`,
      }),
    (w) =>
      succeeding(w, 1, {
        chosen: () =>
          say`When ${w.ruler(1)} ${w.died(1)} in ${w.place()} with no heir by law, ${w.realm(0)} passed to ${w.heir()}`,
        elected: () =>
          say`On the death of ${w.ruler(1)} in ${w.place()}, the notables of ${w.realm(0)} elected ${w.heir()}`,
        born: () =>
          say`On the death of ${w.ruler(1)} in ${w.place()}, ${w.heir()} came to rule ${w.realm(0)}`,
      }),
    (w) =>
      succeeding(w, 2, {
        chosen: () =>
          say`${w.realm(0)} had no heir by law when ${w.ruler(1)} ${w.died(1)} in ${w.place()}, and ${w.heir()} was chosen`,
        elected: () =>
          say`${w.realm(0)} elected ${w.heir()} in ${w.place()} when ${w.ruler(1)} died`,
        born: () =>
          say`${w.ruler(1)} ${w.died(1)} in ${w.place()}, and ${w.realm(0)} passed to ${w.heir()}`,
      }),
    (w) =>
      succeeding(w, 3, {
        chosen: () =>
          say`${w.ruler(0)} was chosen in ${w.place()} to follow ${w.late()}, who had no heir by law, as ruler of ${w.realm(0)}`,
        elected: () =>
          say`${w.ruler(0)} was elected in ${w.place()} to follow ${w.late()} as ruler of ${w.realm(0)}`,
        born: () =>
          say`At ${w.place()}, ${w.ruler(0)} followed ${w.late()} as ruler of ${w.realm(0)}`,
      }),
    (w) => {
      const n = w.reignYears(1);
      if (n < 2) return null;
      return succeeding(w, 4, {
        chosen: () =>
          say`After ${years(n)} as ruler, ${w.ruler(1)} ${w.died(1)} in ${w.place()} with no heir by law, and ${w.heir()} was chosen to rule ${w.realm(0)}`,
        elected: () =>
          say`After ${years(n)} as ruler, ${w.ruler(1)} ${w.died(1)} in ${w.place()}, and ${w.realm(0)} elected ${w.heir()}`,
        born: () =>
          say`After ${years(n)} as ruler, ${w.ruler(1)} ${w.died(1)} in ${w.place()}, and ${w.heir()} inherited ${w.realm(0)}`,
      });
    },
    (w) => {
      const n = w.reignYears(1);
      return n < 2 || laidDown(w)
        ? null
        : say`${w.realm(0)} had a new ruler at ${w.place()}, ${w.ruler(0)}, after ${years(n)} under ${w.late()}${w.regentClause()}`;
    },
  ],
  // Subjects: the ruler.
  accident: [(w) => accidentTold(w, 0), (w) => accidentTold(w, 1)],
  // Subjects: the ruler, then the murderer when it is known.
  murder: [
    (w) =>
      w.e.subjects.length > 1
        ? say`In ${w.place()}, ${w.tied(1, 0)} had ${w.ruler(0)}, ruler of ${w.realm(0)}, murdered`
        : say`${w.ruler(0)}, ruler of ${w.realm(0)}, was murdered in ${w.place()}, and nobody ever learned by whom`,
    (w) =>
      w.e.subjects.length > 1
        ? say`${w.ruler(0)}, who ruled ${w.realm(0)}, died in ${w.place()} by the hand of ${w.tied(1, 0)}`
        : say`In ${w.place()}, ${w.ruler(0)}, who ruled ${w.realm(0)}, was found stabbed one morning; the murderer was never named`,
    (w) =>
      w.e.subjects.length > 1
        ? null
        : say`Poison ended the rule of ${w.ruler(0)} over ${w.realm(0)}${forYears(w) === "" ? "" : " after"}${forYears(w).replace(" for", "")}, in ${w.place()}, and many were suspected`,
  ],
  // Subjects: the ruler, then the monastery if there was one to go to.
  abdication: [
    (w) =>
      say`In ${w.place()}, ${w.ruler(0)} laid down the crown of ${w.realm(0)}${intoMonastery(w)}`,
    (w) =>
      w.reignYears(0) < 2
        ? say`${w.ruler(0)} gave up the throne of ${w.realm(0)} in ${w.place()}${intoMonastery(w)}`
        : say`After ${years(w.reignYears(0))} on the throne of ${w.realm(0)}, ${w.ruler(0)} gave it up in ${w.place()}${intoMonastery(w)}`,
  ],
  // Realms: the ruler's, then the captor; subjects: the ruler, then who governs meanwhile.
  "ruler-captured": [
    (w) =>
      say`${w.realm(1)} took ${w.ruler(0)}, ruler of ${w.realm(0)}, prisoner at ${w.place()} in ${w.warFor(0)}, and ${w.tied(1, 0)} governed at home`,
    (w) =>
      say`In ${w.warFor(0)}, ${w.ruler(0)} was led away from ${w.place()} a prisoner of ${w.realm(1)}; ${w.realm(0)} was governed by ${w.tied(1, 0)}`,
    (w) =>
      say`${w.realm(0)} lost more than a battle at ${w.place()}: its ruler ${w.ruler(0)} fell into the hands of ${w.realm(1)}, and ${w.tied(1, 0)} had to govern while ${w.warFor(0)} went on`,
  ],
  // Realms: the ruler's and the captor, as far as they stand; subjects: the ruler, then who governed.
  "ruler-freed": [(w) => freedTold(w, 0), (w) => freedTold(w, 1)],
  // Subjects: the usurper, the deposed ruler, then the regent if there was one other than the usurper.
  usurpation: [
    (w) =>
      byMurder(w)
        ? say`In ${w.place()}, ${w.ruler(0)} took the throne of the murdered ${w.ruler(1)} and ruled ${w.realm(0)}`
        : inPrison(w)
          ? say`While ${w.ruler(1)} sat in a foreign prison, ${w.ruler(0)} took the throne of ${w.realm(0)} in ${w.place()}`
          : say`In ${w.place()}, ${w.ruler(0)} seized the throne of ${w.realm(0)} from ${w.ruler(1)}`,
    (w) =>
      byMurder(w)
        ? say`${w.ruler(0)} had ${w.self(0)} crowned in ${w.place()}, and ${w.realm(0)} obeyed the murderer of ${w.ruler(1)}`
        : inPrison(w)
          ? say`${w.ruler(0)} would not wait for the captive ${w.ruler(1)} to come home, and had ${w.self(0)} crowned in ${w.place()} as ruler of ${w.realm(0)}`
          : say`${w.ruler(0)} overthrew ${w.ruler(1)} in ${w.place()} and took ${w.realm(0)} for ${w.self(0)}`,
    (w) =>
      byMurder(w) || inPrison(w)
        ? null
        : say`${w.ruler(1)} lost the throne of ${w.realm(0)} to ${w.ruler(0)}, who seized it in ${w.place()}`,
  ],
  // Subjects: the founder, then the dynasty.
  "dynasty-founded": [
    (w) =>
      say`In ${w.place()}, ${w.subject(0)} founded ${w.subjectHouse(1)} as ruler of ${w.realm(0)}`,
    (w) =>
      say`${w.subjectHouse(1)} began with ${w.subject(0)}, ruler of ${w.realm(0)}, in ${w.place()}`,
    (w) =>
      say`${w.subject(0)}, who ruled ${w.realm(0)} from ${w.place()}, was the first of ${w.subjectHouse(1)}`,
    (w) =>
      say`${w.realm(0)} came under a new house at ${w.place()}: ${w.subjectHouse(1)}, founded by ${w.subject(0)}`,
  ],
  // Subjects: the founder, the branch, then the senior dynasty.
  "cadet-branch-founded": [
    (w) =>
      say`In ${w.place()}, ${w.subject(0)} founded ${w.subjectHouse(1)}, a cadet branch of ${w.subjectHouse(2)}, to rule ${w.realm(0)}`,
    (w) =>
      say`${w.subjectHouse(1)} branched from ${w.subjectHouse(2)} when ${w.subject(0)} took ${w.realm(0)} in ${w.place()}`,
    (w) =>
      say`${w.subject(0)} of ${w.subjectHouse(2)} came to rule ${w.realm(0)} at ${w.place()} and founded a cadet branch, ${w.subjectHouse(1)}`,
  ],
  // Subjects: the dynasty, then its last member.
  "dynasty-extinct": [
    (w) => say`With the death of ${w.subject(1)} in ${w.place()}, ${w.subjectHouse(0)} died out`,
    (w) => say`${w.subjectHouse(0)} ended with the death of ${w.subject(1)} in ${w.place()}`,
    (w) => say`${w.subject(1)} died in ${w.place()}, the last of ${w.subjectHouse(0)}`,
    (w) => say`Nobody was left of ${w.subjectHouse(0)} after ${w.subject(1)} died in ${w.place()}`,
  ],
  "law-changed": [
    (w) => say`In ${w.place()}, ${w.realm(0)} changed its law of succession to ${w.lawWords()}`,
    (w) =>
      say`In ${w.place()} the rulers of ${w.realm(0)} were from then on chosen by ${w.lawWords()}`,
    (w) => say`${w.realm(0)} made ${w.lawWords()} its law of succession, in ${w.place()}`,
  ],
  // Subjects: the route; settlements: its two markets; realms: their owners.
  "route-opened": [
    (w) =>
      say`A ${w.routeWord()} opened from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}, carrying ${w.routeGoods()}${w.realmsTail()}`,
    (w) =>
      say`Merchants of ${w.settlement(0)} in ${w.place()} and of ${w.settlement(1)} opened a ${w.routeWord()} for ${w.routeGoods()}${w.realmsTail()}`,
    (w) =>
      say`${w.settlement(0)} in ${w.place()} and ${w.settlement(1)} began to trade in ${w.routeGoods()} by a new ${w.routeWord()}${w.realmsTail()}`,
    (w) =>
      say`A new ${w.routeWord()} brought ${w.routeGoods()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}${w.realmsTail(", within ", ", between ")}`,
  ],
  "route-closed": [
    (w) =>
      say`${w.realmsTail("Within ", "Between ", ", ")}the ${w.routeWord()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)} closed`,
    (w) =>
      say`Trade in ${w.routeGoods()} ceased from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}${w.realmsTail(", in ", ", across the border of ")}`,
    (w) =>
      say`No more ${w.routeGoods()} went by ${w.routeWord()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}${w.realmsTail(", in ", ", between ")}`,
    (w) =>
      say`Merchants no longer used the ${w.routeWord()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}${w.realmsTail(", within ", ", between ")}`,
  ],
  "route-turned": [
    (w) =>
      say`The ${w.routeWord()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}${w.realmsTail(", within ", ", between ", ",")} now carried more ${w.routeTurn().now} than ${w.routeTurn().before}`,
    (w) =>
      say`Merchants of ${w.settlement(0)} in ${w.place()} and of ${w.settlement(1)} turned from ${w.routeTurn().before} to ${w.routeTurn().now}${w.realmsTail(", within ", ", between ")}`,
    (w) =>
      say`${w.routeTurn().now} took the place of ${w.routeTurn().before} on the ${w.routeWord()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}${w.realmsTail(", within ", ", between ")}`,
    (w) =>
      say`Once a way for ${w.routeTurn().before}, the ${w.routeWord()} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)} came to be one for ${w.routeTurn().now}${w.realmsTail(", within ", ", between ")}`,
  ],
  // Provinces: the lands of the source.
  "source-found": [
    (w) => say`${sourcePeople(w)} began to ${sourceOf(w).work}`,
    (w) => say`${sourceOf(w).found} in ${w.place()}${homeOf(w)}${w.realmsTail(", in ")}`,
    (w) =>
      say`Merchants heard of ${sourceOf(w).good} in ${w.place()}${homeOf(w)}${w.realmsTail(", in ")}`,
  ],
  "craft-begun": [
    (w) =>
      w.e.actor >= 0
        ? say`${w.ruler(0)} of ${w.realm(0)} brought ${craftOf(w).who} to ${w.settlement(0)} in ${w.place()}, and they began to ${craftOf(w).work}`
        : say`${w.realmsTail("In ", "In ", ", ")}the ${craftOf(w).who} of ${w.settlement(0)} in ${w.place()} began to sell their ${craftOf(w).good} far and wide`,
    (w) =>
      say`${w.settlement(0)} in ${w.place()} became known for its ${craftOf(w).good}${w.realmsTail(", in ")}`,
    (w) =>
      say`Workshops opened in ${w.settlement(0)} in ${w.place()} to ${craftOf(w).work}${w.realmsTail(", in ")}`,
  ],
  "craft-ended": [
    (w) =>
      say`${w.realmsTail("In ", "In ", ", ")}the ${craftOf(w).shops} of ${w.settlement(0)} in ${w.place()} ${craftOf(w).stopped}`,
    (w) =>
      say`No more ${craftOf(w).good} came from ${w.settlement(0)} in ${w.place()}${w.realmsTail(", in ")}`,
    (w) =>
      say`${w.settlement(0)} in ${w.place()} lost its ${craftOf(w).who}${w.realmsTail(", in ")}`,
  ],
  "secret-out": [
    (w) =>
      say`The secret of ${secretOf(w)} was out: ${w.realm(0)} had learned it too, in ${w.place()}`,
    (w) => say`Now that ${w.realm(0)} knew it in ${w.place()}, ${secretOf(w)} was a secret no more`,
    (w) =>
      say`From ${w.place()} in ${w.realm(0)}, others soon learned what a few realms had kept to themselves: ${secretOf(w)}`,
  ],
  // Settlements: the first and the last market on it.
  "road-rose": [
    (w) =>
      say`Merchants took ${roadOf(w).good} all the way from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)} now, and people spoke of ${roadOf(w).link}`,
    (w) =>
      say`The way of ${roadOf(w).good} from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)} had a name now: ${roadOf(w).link}`,
    (w) =>
      say`Over ${roadOf(w).markets} markets, ${roadOf(w).link} now led from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}`,
  ],
  "road-moved": [
    (w) =>
      say`Merchants gave ${roadOf(w).link} another course: it led from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)} now`,
    (w) =>
      say`From ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}, ${roadOf(w).link} went another way from now on`,
  ],
  "road-fell": [
    (w) =>
      say`No more ${roadOf(w).good} went from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}, and ${roadOf(w).link} fell silent`,
    (w) =>
      say`Nobody travelled ${roadOf(w).link} any more, from ${w.settlement(0)} in ${w.place()} to ${w.settlement(1)}`,
  ],
  "source-spent": [
    (w) => say`${sourceOf(w).end} ${w.place()}${homeOf(w)}${w.realmsTail(", in ")}`,
    (w) =>
      say`No more ${sourceOf(w).good} came from ${w.place()}${homeOf(w)}${w.realmsTail(", in ")}`,
    (w) => say`${sourcePeople(w)} had no more ${sourceOf(w).good} to sell`,
  ],
  // Subjects: the husband, then the wife; realms: the husband's house's, then the wife's.
  "royal-marriage": [
    (w) =>
      say`In ${w.place()}, ${w.subject(0)} of ${w.realm(0)} married ${w.subject(1)} of ${w.realm(1)}`,
    (w) =>
      say`${w.subject(1)} of ${w.realm(1)} was wed to ${w.subject(0)} of ${w.realm(0)} in ${w.place()}`,
    (w) =>
      say`A marriage in ${w.place()} joined ${w.subject(0)} of ${w.realm(0)} and ${w.subject(1)} of ${w.realm(1)}`,
    (w) =>
      say`${w.realm(0)} and ${w.realm(1)} made a match in ${w.place()}: ${w.subject(0)} married ${w.subject(1)}`,
    (w) =>
      say`${w.subject(1)} of ${w.realm(1)} became the wife of ${w.subject(0)} of ${w.realm(0)} in ${w.place()}`,
    (w) => {
      const [his, hers] = [w.houseOf(0), w.houseOf(1)];
      return his === null || hers === null
        ? null
        : say`${w.subject(0)} of ${his} and ${w.subject(1)} of ${hers} were married in ${w.place()}, a tie between ${w.realm(0)} and ${w.realm(1)}`;
    },
  ],
  // Realms: the receiver, then the giver. Subjects: the bride and the groom of a dowry, or the treaty of a sale.
  "province-transferred": [
    (w) =>
      sold(w)
        ? say`${w.realm(1)} sold ${w.place()} to ${w.realm(0)}`
        : forRuler(w)
          ? say`${w.realm(1)} gave ${w.place()} to ${w.realm(0)} for the freedom of its ruler, ${w.subject(0)}`
          : say`${w.realm(1)} gave ${w.place()} to ${w.realm(0)} as the dowry of ${w.subject(0)}`,
    (w) =>
      sold(w)
        ? say`${w.place()} was sold by ${w.realm(1)} to ${w.realm(0)}`
        : forRuler(w)
          ? say`${w.place()} was the price that ${w.realm(1)} paid ${w.realm(0)} for ${w.subject(0)}, its captive ruler`
          : say`${w.place()} passed from ${w.realm(1)} to ${w.realm(0)} with ${w.subject(0)}, the bride of ${w.subject(1)}`,
  ],
  // Realms: the two allies.
  "alliance-formed": [
    (w) => say`${w.realm(0)} and ${w.realm(1)} made an alliance at ${w.place()}`,
    (w) => say`At ${w.place()}, ${w.realm(0)} swore an alliance with ${w.realm(1)}`,
    (w) => say`${w.realm(0)} became the ally of ${w.realm(1)} at ${w.place()}`,
  ],
  "alliance-ended": [
    (w) => say`${w.realm(0)} and ${w.realm(1)} ended their alliance at ${w.place()}`,
    (w) => say`At ${w.place()}, the alliance of ${w.realm(0)} and ${w.realm(1)} was dissolved`,
  ],
  // Realms: the vassal, then the overlord.
  "vassal-sworn": [
    (w) => say`${w.realm(0)} swore fealty to ${w.realm(1)} at ${w.place()}`,
    (w) => say`At ${w.place()}, ${w.realm(0)} became a vassal of ${w.realm(1)}`,
    (w) => say`${w.realm(1)} became the overlord of ${w.realm(0)} at ${w.place()}`,
    (w) =>
      livesFrom(w, 0) === "forest"
        ? say`${w.realm(0)} swore fealty to ${w.realm(1)} at ${w.place()}, and its hunters owed the overlord furs every year`
        : null,
    (w) =>
      livesFrom(w, 0) === "forest"
        ? say`At ${w.place()}, ${w.realm(0)} kept its woods but became a vassal of ${w.realm(1)}, for a yearly load of furs`
        : null,
  ],
  "vassal-freed": [
    (w) => say`${w.realm(0)} was freed of its fealty to ${w.realm(1)} at ${w.place()}`,
    (w) => say`At ${w.place()}, ${w.realm(0)} was no longer a vassal of ${w.realm(1)}`,
  ],
  // Realms: the payer, then the receiver of a tribute.
  "treaty-signed": [
    (w) => say`${w.realm(0)} agreed at ${w.place()} to pay tribute to ${w.realm(1)}`,
    (w) => say`At ${w.place()}, ${w.realm(0)} bound itself to pay tribute to ${w.realm(1)}`,
    (w) =>
      say`By a treaty made at ${w.place()}, ${w.realm(1)} was to have tribute from ${w.realm(0)}`,
    (w) => say`${w.realm(0)} had to pay tribute to ${w.realm(1)}, as agreed at ${w.place()}`,
    (w) =>
      afterRaid(w)
        ? say`At ${w.place()}, ${w.realm(0)} bought peace from the riders of ${w.realm(1)} with a yearly tribute`
        : null,
    (w) =>
      afterRaid(w)
        ? say`${w.realm(0)} agreed at ${w.place()} to a yearly tribute, so that ${w.realm(1)} would raid it no more`
        : null,
    (w) =>
      livesFrom(w, 0) === "forest"
        ? say`At ${w.place()}, ${w.realm(0)} agreed to pay ${w.realm(1)} a yearly tribute in furs`
        : null,
  ],
  "treaty-ended": [
    (w) => say`${w.realm(0)} paid its last tribute to ${w.realm(1)} at ${w.place()}`,
    (w) => say`At ${w.place()}, the tribute of ${w.realm(0)} to ${w.realm(1)} came to an end`,
    (w) => say`${w.realm(1)} received the last tribute of ${w.realm(0)} at ${w.place()}`,
    (w) => {
      const cause = w.e.causes[0];
      return cause?.kind === "condition" && cause.code === "strength-advantage"
        ? say`At ${w.place()}, ${w.realm(0)} refused ${w.realm(1)} any further tribute`
        : null;
    },
  ],
  // Realms: whose ships they were, and who held the shore; settlements: their harbour; peoples: who
  // lived there; provinces: that of the harbour and the shore.
  "lands-met": [
    (w) =>
      say`Sailors from ${w.settlement(0)} in ${w.realm(0)} came ashore in ${w.place()}, a land that nobody they knew had ever seen, and met ${w.people(0)}${w.otherRealms(" of ")}`,
    (w) =>
      say`${w.people(0)} of ${w.place()}${w.otherRealms(" in ")} saw strange sails: a ship had found the way to their shore from ${w.settlement(0)}, a harbour of ${w.realm(0)}`,
    (w) =>
      say`A ship of ${w.realm(0)} that had left ${w.settlement(0)} for the open sea reached ${w.place()}${w.otherRealms(" in ")}, where ${w.people(0)} had never heard of its home`,
    (w) =>
      say`In ${w.place()}${w.otherRealms(", a land of ")}, ${w.people(0)} and the sailors of ${w.settlement(0)} in ${w.realm(0)} stood before each other for the first time`,
    (w) =>
      say`The sea between ${w.settlement(0)} in ${w.realm(0)} and ${w.place()}${w.otherRealms(" in ")} was crossed for the first time, and ${w.people(0)} met strangers of whom nobody there had ever heard`,
    (w) =>
      say`Out of ${w.settlement(0)}, sailors of ${w.realm(0)} went on until they found land: ${w.place()}, where ${w.people(0)}${w.otherRealms(" of ")} took them in`,
    (w) =>
      w.e.realms.length > 1
        ? say`${w.realm(1)} received guests from beyond the sea in ${w.place()}, where ${w.people(0)} lived: the crew of a ship from ${w.settlement(0)} in ${w.realm(0)}`
        : null,
  ],
  // Settlements: the new town and the harbour it was founded from; provinces: the same.
  "colony-founded": [
    (w) =>
      say`${w.realm(0)} sent settlers of ${w.people(0)} from ${w.settlement(1)} across the sea to found the colony of ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`Settlers of ${w.people(0)} from ${w.settlement(1)} in ${w.realm(0)} crossed the sea and founded the colony of ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`${w.people(0)} of ${w.settlement(1)}, a harbour of ${w.realm(0)}, founded the colony of ${w.settlement(0)} across the sea in ${w.place()}`,
    (w) =>
      say`Ships of ${w.realm(0)} carried settlers of ${w.people(0)} from ${w.settlement(1)} across the sea to ${w.place()}, where they built ${w.settlement(0)}`,
  ],
  // Realms: the one it leaves; settlements: its seat, and the harbour it was founded from while
  // the realm still holds that.
  "colony-freed": [
    (w) =>
      say`${colony(w)} broke with ${w.realm(0)}, and ${w.people(0)} there chose rulers of their own`,
    (w) =>
      say`${w.people(0)} in ${colony(w)} would no longer obey ${w.realm(0)} across the sea and broke away`,
    (w) =>
      w.e.settlements.length > 1
        ? say`${w.settlement(0)} in ${w.place()} closed its gates to the ships of ${w.settlement(1)}, and ${w.people(0)} of the colony freed themselves from ${w.realm(0)}`
        : null,
    (w) => say`${w.realm(0)} lost ${colony(w)}, where ${w.people(0)} ruled themselves from then on`,
  ],
  // Realms: the league, then those that lost a city to it; settlements: its seat, then the others.
  "league-formed": [
    (w) =>
      say`${w.towns()} leagued together as ${w.realm(0)}, under ${w.people(0)} and with their council in ${w.place()}${w.otherRealms(", and turned their backs on ")}`,
    (w) =>
      say`In ${w.place()}, envoys of ${w.towns()} swore to stand by each other, and ${w.realm(0)} of ${w.people(0)} began${w.otherRealms(", to the anger of ")}`,
    (w) =>
      say`${w.people(0)} of ${w.towns()} shut their gates to every lord and founded ${w.realm(0)} in ${w.place()}${w.otherRealms(", free of ")}`,
  ],
  "league-joined": [
    (w) =>
      say`${w.settlement(0)} in ${w.place()} joined ${w.realm(0)}${w.otherRealms(" and left ")}`,
    (w) =>
      say`${w.realm(0)} took in ${w.settlement(0)} in ${w.place()}${w.otherRealms(", a loss to ")}`,
    (w) =>
      say`${w.settlement(0)} in ${w.place()} swore the oath of ${w.realm(0)}${w.otherRealms(" and shut its gates to ")}`,
  ],
  "league-parted": [
    (w) =>
      w.e.settlements.length > 1
        ? say`${w.realm(0)} parted at its council in ${w.place()}, and ${w.towns()} each went their own way`
        : say`${w.realm(0)} parted at its council in ${w.place()}, and ${w.settlement(0)} stood alone again`,
    (w) =>
      w.e.settlements.length > 1
        ? say`In ${w.place()}, the cities of ${w.realm(0)} gave each other back their oaths, and ${w.towns()} ruled themselves again`
        : say`In ${w.place()}, the cities of ${w.realm(0)} gave each other back their oaths, and ${w.settlement(0)} was left to itself`,
  ],
  // Subjects: the new head, then the one before.
  "head-chosen": [
    (w) => {
      const lost = LOST_AWAY[w.out(1)];
      return lost === undefined
        ? say`${chosenBy(w)} ${w.realm(0)} chose ${w.ruler(0)} in ${w.place()} to follow ${w.ruler(1)}`
        : say`${w.ruler(1)} had ${lost}, and ${chosenBy(w).replace("The", "the")} ${w.realm(0)} chose ${w.ruler(0)} in ${w.place()}`;
    },
    (w) => {
      const lost = LOST_AWAY[w.out(1)];
      return lost === undefined
        ? say`${w.ruler(0)} followed ${w.ruler(1)} at the head of ${w.realm(0)} in ${w.place()}`
        : say`In ${w.place()}, ${w.ruler(0)} took the place of ${w.ruler(1)}, who had ${lost}, at the head of ${w.realm(0)}`;
    },
    (w) => {
      if (headForLife(w))
        return say`${w.ruler(0)} was chosen in ${w.place()} to speak for the gods of ${w.realm(0)} after ${w.ruler(1)}`;
      // Whoever died in office handed nothing on.
      const out = w.out(1);
      return out !== "" && out !== "term"
        ? null
        : say`${w.ruler(1)} handed the seal of ${w.realm(0)} in ${w.place()} on to ${w.ruler(0)}`;
    },
  ],
  // Realms: the temple state, then the realm it broke from; subjects: its head, then its faith.
  "temple-founded": [
    (w) =>
      say`The priests of ${w.faith(w.e.subjects[1]?.id)} took ${w.settlement(0)} in ${w.place()}${w.others(", with ")} out of the hands of ${w.realm(1)}, and ${w.ruler(0)} became the first head of ${w.realm(0)} among ${w.people(0)}`,
    (w) =>
      say`At ${w.settlement(0)} in ${w.place()}, holy to ${w.faith(w.e.subjects[1]?.id)}, ${w.people(0)} would obey only their priests: they left ${w.realm(1)}, and ${w.realm(0)} began under ${w.ruler(0)}${w.others(", over ")}`,
  ],
  // Subjects: the author, then the book; settlement: the place it was written in.
  "book-written": [
    (w) =>
      say`At ${w.settlement(0)}, in ${w.place()}${w.realmsTail()}, ${w.subject(0)} wrote ${bookOf(w)}`,
    (w) =>
      say`${w.subject(0)} finished ${bookOf(w)} at ${w.settlement(0)}, in ${w.place()}${w.realmsTail()}`,
    (w) =>
      say`A new book came out of the school at ${w.settlement(0)} in ${w.place()}${w.realmsTail()}: ${bookOf(w)}, by ${w.subject(0)}`,
  ],
  // Realm: whose court it goes to; settlements: where it was made, then the seat, if another.
  // Subjects: the treasure, then the ruler or the prophet it was made for.
  "treasure-made": [(w) => madeTold(w, 0), (w) => madeTold(w, 1)],
  // Realms: who has it now, then who had it; settlements: where it was, then where it lies now.
  // Subjects: the treasure, then the faith it was taken from.
  "treasure-taken": [(w) => takenTold(w, 0), (w) => takenTold(w, 1)],
  // Realms: who has it now, then who had it; settlements: where it lies now, then where it was.
  // Subjects: the treasure, then who brought, freed or gave it, then the faith it went to.
  "treasure-given": [(w) => givenTold(w, 0), (w) => givenTold(w, 1)],
  // Realms: the buyer, then the seller; settlements: their seats.
  "treasure-sold": [
    (w) =>
      say`${w.realm(1)} sold ${treasureOf(w)} from ${w.settlement(1)} to ${w.realm(0)}, and it went to ${w.settlement(0)}, in ${w.place()}`,
    (w) =>
      say`${w.realm(0)} bought ${treasureOf(w)} from ${w.realm(1)}: it was brought from ${w.settlement(1)} to ${w.settlement(0)}, in ${w.place()}`,
  ],
  "treasure-stolen": [
    (w) =>
      say`Thieves took ${treasureOf(w)} from ${w.settlement(0)}, in ${w.place()}${w.realmsTail()}, and nobody knew where it had gone`,
    (w) =>
      say`One morning ${treasureOf(w)} was gone from ${w.settlement(0)}, in ${w.place()}${w.realmsTail()}, and the thieves were never caught`,
  ],
  // Subjects: the treasure, then the ruler it was buried with.
  "treasure-lost": [(w) => lostTold(w, 0), (w) => lostTold(w, 1)],
  // Settlements: where it was found, then the seat it was brought to, if another.
  "treasure-found": [(w) => foundTold(w, 0), (w) => foundTold(w, 1)],
  // Subjects: the books whose last copy was lost, three at most.
  "library-burned": [
    (w) => say`${w.settlement(0)}, in ${w.place()}, lost ${booksLost(w)}${lastCopies(w)}`,
    (w) => {
      const { burned } = libraryLoss(w);
      return say`At ${w.settlement(0)}, in ${w.place()}, ${booksLost(w)} ${burned === 1 ? "was" : "were"} destroyed${lastCopies(w)}`;
    },
    (w) =>
      w.e.subjects.length === 0
        ? null
        : say`At ${w.settlement(0)}, in ${w.place()}, the last copy of ${bookOf(w)} was lost${othersLost(w)}`,
  ],
  // Realms: the raiders', then the one that held the province, if any; peoples: the raiders, then,
  // where no realm held it, who lived there; settlements: the worst struck, three at most.
  raid: [
    (w) =>
      say`${capitalise(raiders(w).band)} of ${w.people(0)} came out of ${w.realm(0)} to raid ${raided(w)}: ${raiders(w).they} ${raidDone(w)}`,
    (w) =>
      say`${w.realm(0)}${w.ofPeople(0, ", the realm of ")} raided ${raided(w)}: its ${raiders(w).men} ${raidDone(w)}`,
    (w) =>
      say`${raided(w, ",")} was raided${raiders(w).from} by ${w.people(0)} of ${w.realm(0)}, who ${raidDone(w)}`,
    (w) =>
      say`${w.people(0)} of ${w.realm(0)} ${raiders(w).went} ${raided(w, ",")} and ${raidDone(w)}`,
    (w) =>
      w.e.realms.length > 1
        ? say`In ${w.place()}, which ${w.realm(1)} held, ${raiders(w).men} of ${w.people(0)} from ${w.realm(0)} ${raidDone(w)}`
        : null,
  ],
  // Realms: the one at war, then the one its soldiers come from; peoples: the soldiers'.
  "soldiers-hired": [
    (w) =>
      say`${w.realm(0)} hired about ${menHired(w)} soldiers of ${w.people(0)} at ${w.place()} in ${w.realm(1)} to fight in ${w.warFor(0)}`,
    (w) =>
      say`About ${menHired(w)} men of ${w.people(0)} went from ${w.place()} in ${w.realm(1)} to fight in ${w.warFor(0)} for the pay of ${w.realm(0)}`,
    (w) =>
      say`${w.realm(0)} sent silver to ${w.place()}, and ${w.realm(1)} sent it about ${menHired(w)} men of ${w.people(0)} for ${w.war(0)}`,
    (w) =>
      say`At ${w.place()}, ${w.realm(1)} promised ${w.realm(0)} about ${menHired(w)} soldiers of ${w.people(0)} for ${w.war(0)}, at a price`,
  ],
  // Settlements: the two whose clans fought, the one that was struck last at the end.
  feud: [
    (w) =>
      say`After ${feudOf(w).time} of feuding, the clans of ${w.settlement(0)} and ${w.settlement(1)} in ${heldLand(w)} made peace: ${feudOf(w).lost} of ${w.people(0)} were dead${feudFire(w, ", and ", " had burned down")}`,
    (w) =>
      say`A feud between two clans of ${w.people(0)}, at ${w.settlement(0)} and ${w.settlement(1)} in ${heldLand(w)}, ended after ${feudOf(w).time}: it had killed ${feudOf(w).lost} people${feudFire(w, " and burned down ", "")}`,
    (w) =>
      say`The elders of ${w.people(0)} in ${heldLand(w)} settled the feud of ${w.settlement(0)} and ${w.settlement(1)}, which had taken ${feudOf(w).time} and ${feudOf(w).lost} lives${feudFire(w, ", and ", " with them")}`,
    (w) =>
      struckShare(w) === null
        ? null
        : say`Clansmen of ${w.settlement(0)} set fire to ${w.settlement(1)} in ${heldLand(w)} and burned down ${struckShare(w)!} of it, the last blow of a feud among ${w.people(0)} that had killed ${feudOf(w).lost} in ${feudOf(w).time}`,
  ],
  // Subjects: the epidemic; settlements: the market where it broke out.
  "epidemic-began": [
    (w) => say`${w.epidemic(w.e.subjects[0]?.id)} broke out at ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`At ${w.settlement(0)} in ${w.place()}, the first fell sick with ${w.epidemic(w.e.subjects[0]?.id)}`,
    (w) => say`${w.epidemic(w.e.subjects[0]?.id)} began at ${w.settlement(0)}, in ${w.place()}`,
  ],
  // Subjects: the epidemic; realms: the realm it reached, at the event's province.
  "epidemic-reached": [
    (w) => say`${w.epidemic(w.e.subjects[0]?.id)} reached ${w.realm(0)} at ${w.place()}`,
    (w) => say`At ${w.place()}, ${w.realm(0)} was struck by ${w.epidemic(w.e.subjects[0]?.id)}`,
    (w) => say`${w.epidemic(w.e.subjects[0]?.id)} spread to ${w.place()} and so to ${w.realm(0)}`,
    (w) =>
      say`In ${w.place()}, people of ${w.realm(0)} began to fall sick with ${w.epidemic(w.e.subjects[0]?.id)}`,
  ],
  // Subjects: the epidemic; settlements: the market where it broke out.
  "epidemic-ended": [
    (w) =>
      say`${w.epidemic(w.e.subjects[0]?.id)}, which broke out at ${w.settlement(0)}, died out, having killed ${tollOf(w)}`,
    (w) =>
      say`The last of the sick recovered from ${w.epidemic(w.e.subjects[0]?.id)}, which had killed ${tollOf(w)} since it broke out at ${w.settlement(0)}`,
  ],
  // Subjects: the religion, then its prophet; peoples: the prophet's; settlements: the city where it began.
  "religion-founded": [
    (w) =>
      taughtIn(w) !== null
        ? null
        : say`${w.person(w.e.subjects[1]?.id, "a prophet")} of ${w.people(0)} began to preach ${w.faith(w.e.subjects[0]?.id)} at ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      taughtIn(w) !== null
        ? null
        : say`At ${w.settlement(0)} in ${w.place()}, the prophet ${w.person(w.e.subjects[1]?.id, "a prophet")} of ${w.people(0)} founded ${w.faith(w.e.subjects[0]?.id)}`,
    // What the prophet taught, where somebody wrote it down.
    ...taught(
      (w, rule) =>
        say`${w.person(w.e.subjects[1]?.id, "a prophet")} of ${w.people(0)} began to preach ${w.faith(w.e.subjects[0]?.id)} at ${w.settlement(0)} in ${w.place()}: ${rule}`,
      (w, rule) =>
        say`At ${w.settlement(0)} in ${w.place()}, the prophet ${w.person(w.e.subjects[1]?.id, "a prophet")} of ${w.people(0)} founded ${w.faith(w.e.subjects[0]?.id)}, in which ${rule}`,
      (w, rule) =>
        say`Crowds in ${w.settlement(0)} in ${w.place()} came to hear ${w.person(w.e.subjects[1]?.id, "a prophet")} of ${w.people(0)}, who taught that ${rule}, and so began ${w.faith(w.e.subjects[0]?.id)}`,
    ),
  ],
  // Subjects: the new religion, then the one it broke from; realms: the realm that took it up.
  "religion-schism": [
    (w) =>
      quarrelOf(w.e.causes) !== null
        ? null
        : say`At ${w.place()}, ${w.faith(w.e.subjects[0]?.id)} broke away from ${w.faith(w.e.subjects[1]?.id)} and spread through ${w.realm(0)}`,
    (w) =>
      quarrelOf(w.e.causes) !== null
        ? null
        : say`${w.realm(0)} split from ${w.faith(w.e.subjects[1]?.id)} at ${w.place()} to follow ${w.faith(w.e.subjects[0]?.id)}`,
    // What the quarrel was about, where somebody wrote it down.
    ...quarrel(
      (w, { over }) =>
        say`At ${w.place()}, ${w.faith(w.e.subjects[0]?.id)} broke away from ${w.faith(w.e.subjects[1]?.id)} over ${over}, and spread through ${w.realm(0)}`,
      (w, { over, ruling }) =>
        say`${w.realm(0)} left ${w.faith(w.e.subjects[1]?.id)} at ${w.place()} over ${over}: in ${w.faith(w.e.subjects[0]?.id)}, ${ruling}`,
      (w, { over }) =>
        say`The quarrel over ${over} split ${w.faith(w.e.subjects[1]?.id)}: at ${w.place()}, ${w.realm(0)} went over to ${w.faith(w.e.subjects[0]?.id)}`,
      (w, { ruling }) =>
        say`At ${w.place()}, ${w.realm(0)} broke with ${w.faith(w.e.subjects[1]?.id)} and founded ${w.faith(w.e.subjects[0]?.id)}, in which ${ruling}`,
    ),
  ],
  // Subjects: the religion; settlements: its holy city; realms: whose it is, if anybody's.
  "council-held": quarrel(
    (w, { ruling }) =>
      say`A council of ${w.faith(w.e.subjects[0]?.id)} met at ${inPlace(w)}${w.realmsTail(" in ")}: from then on, ${ruling}`,
    (w, { over, ruling }) =>
      say`At ${inPlace(w)}${w.realmsTail(" in ")}, the elders of ${w.faith(w.e.subjects[0]?.id)} argued for months over ${over}, until it was settled that ${ruling}`,
    (w, { ruling }) =>
      say`Priests of ${w.faith(w.e.subjects[0]?.id)} from many lands came together at ${inPlace(w)}${w.realmsTail(" in ")}, and ruled that ${ruling}`,
    (w, { over, ruling }) =>
      say`The heads of ${w.faith(w.e.subjects[0]?.id)} met at ${inPlace(w)}${w.realmsTail(" in ")}, to put an end to the quarrel over ${over}: ${ruling}`,
  ),
  // Subjects: the religion taken up.
  "realm-converted": [
    (w) => say`${w.realm(0)} took up ${w.faith(w.e.subjects[0]?.id)} at ${w.place()}`,
    (w) => say`At ${w.place()}, ${w.realm(0)} converted to ${w.faith(w.e.subjects[0]?.id)}`,
    (w) => say`${w.realm(0)} made ${w.faith(w.e.subjects[0]?.id)} its own at ${w.place()}`,
  ],
  // Realms: the realm; the effect: the innovation.
  "innovation-appeared": [
    (w) =>
      say`${innovationWords(w).phrase} was first ${innovationWords(w).done} in ${w.place()}, in ${w.realm(0)}`,
    (w) =>
      say`In ${w.place()}, ${w.realm(0)} was the first to ${innovationWords(w).act} ${innovationWords(w).phrase}`,
  ],
  // Realms: the realm that adopts it; the cause names the realm it came from.
  "innovation-adopted": [
    (w) => say`In ${w.place()}, ${w.realm(0)} took up ${innovationWords(w).phrase}`,
    (w) => say`${w.realm(0)} learned ${innovationWords(w).phrase}, in ${w.place()}`,
    (w) => say`${innovationWords(w).phrase} reached ${w.realm(0)} in ${w.place()}`,
    (w) =>
      say`In ${w.place()}, people of ${w.realm(0)} began to ${innovationWords(w).act} ${innovationWords(w).phrase}`,
    (w) => {
      const from = teacherOf(w);
      return from < 0
        ? null
        : say`${w.realm(0)} learned ${innovationWords(w).phrase} from ${w.link("realm", from, "a realm")}, in ${w.place()}`;
    },
  ],
  // Landmarks. Subjects: the landmark, then for a tomb or a statue the ruler it honours or for a
  // palace the ruler who raised it; realms: the builder (begun, built), the sacker (damaged), the
  // owner (rebuilt), whoever pulled down a statue (ruined).
  "landmark-begun": [
    (w) => say`${w.realm(0)} began ${landmarkName(w)}${landmarkSite(w)}${inMemory(w)}`,
    (w) =>
      say`In ${w.place()}, ${w.realm(0)} set to work on ${landmarkName(w)}${atTown(w)}${inMemory(w)}`,
    (w) => say`Work began on ${landmarkName(w)}${landmarkSite(w)}, for ${w.realm(0)}${inMemory(w)}`,
  ],
  "landmark-built": [
    (w) =>
      w.e.realms.length > 0
        ? say`${w.realm(0)} finished ${landmarkName(w)}${landmarkSite(w)}`
        : say`${landmarkName(w)}${landmarkWas(w, "finished")}${landmarkSite(w)}`,
    (w) =>
      w.e.realms.length > 0
        ? say`In ${w.place()}, the builders of ${w.realm(0)} finished ${landmarkName(w)}${atTown(w)}`
        : say`In ${w.place()}, the builders finished ${landmarkName(w)}${atTown(w)}`,
    (w) =>
      w.e.realms.length > 0
        ? say`${landmarkName(w)}${landmarkAside(w)}${landmarkWas(w, "finished")} by ${w.realm(0)}`
        : null,
    (w) =>
      w.e.realms.length > 0
        ? say`${w.realm(0)} now had ${landmarkName(w)}${landmarkSite(w)}: the work was done`
        : null,
  ],
  "landmark-damaged": [
    (w) => {
      const by = harmOf(w);
      const broke = brokeOf(w);
      if (broke !== null) return say`${broke} ${landmarkName(w)}${landmarkSite(w)}`;
      return by !== null
        ? say`${landmarkName(w)}${landmarkAside(w)}${landmarkWas(w, "damaged")}${by}`
        : say`${landmarkName(w)}${landmarkAside(w)}${landmarkVerb(w, " fell", " fell")} into disrepair`;
    },
    (w) => {
      const by = harmOf(w);
      const broke = brokeOf(w);
      if (broke !== null) return say`In ${w.place()}, ${broke} ${landmarkName(w)}${atTown(w)}`;
      if (by === null)
        return say`In ${w.place()}, ${landmarkName(w)}${atTown(w)}${landmarkVerb(w, " fell", " fell")} into disrepair`;
      return w.e.realms.length > 0
        ? say`In ${w.place()}, ${w.realm(0)} damaged ${landmarkName(w)}${atTown(w)} in the fighting`
        : say`In ${w.place()}, ${landmarkName(w)}${atTown(w)}${landmarkWas(w, "damaged")}${by}`;
    },
  ],
  "landmark-rebuilt": [
    (w) => say`${w.realm(0)} rebuilt ${landmarkName(w)}${landmarkSite(w)}`,
    (w) =>
      say`In ${w.place()}, ${landmarkName(w)}${atTown(w)}${landmarkWas(w, "rebuilt")} by ${w.realm(0)}`,
  ],
  "landmark-ruined": [
    (w) =>
      pulledFor(w) !== null
        ? null
        : say`${landmarkName(w)}${landmarkAside(w)}${landmarkVerb(w, " lay", " lay")} in ruins`,
    (w) =>
      pulledFor(w) !== null
        ? null
        : say`In ${w.place()}, ${landmarkName(w)}${atTown(w)}${landmarkWas(w, "left to ruin")}`,
    // A statue: a new realm took the town, or somebody of another house the throne.
    (w) =>
      pulledFor(w) === "town"
        ? say`${w.realm(0)} pulled down ${landmarkName(w)}${landmarkSite(w)}`
        : null,
    (w) =>
      pulledFor(w) === "town"
        ? say`In ${w.place()}, ropes went round ${landmarkName(w)}${atTown(w)}, and people of ${w.realm(0)} pulled`
        : null,
    (w) =>
      pulledFor(w) === "town"
        ? say`${landmarkName(w)}${landmarkAside(w)} was in the way of ${w.realm(0)}, and came down`
        : null,
    (w) =>
      pulledFor(w) === "throne"
        ? say`The new ruler of ${w.realm(0)} had ${landmarkName(w)}${landmarkSite(w)}, pulled down`
        : null,
    (w) =>
      pulledFor(w) === "throne"
        ? say`In ${w.place()}, a crowd pulled down ${landmarkName(w)}${atTown(w)}, now that somebody else ruled ${w.realm(0)}`
        : null,
    (w) =>
      pulledFor(w) === "faith"
        ? say`${w.realm(0)} wanted no images any more, and had ${landmarkName(w)}${landmarkSite(w)}, pulled down`
        : null,
    (w) =>
      pulledFor(w) === "faith"
        ? say`In ${w.place()}, the faithful broke ${landmarkName(w)}${atTown(w)} to pieces, for ${w.realm(0)} now allowed no images of gods or rulers`
        : null,
  ],
  // Realms: who besieges, then who holds the place; settlements: the place; the effect: how it went.
  siege: [
    (w) => {
      const { held, time } = siegeOf(w);
      const siege = say`${w.realm(0)} besieged ${w.settlement(0)} in ${w.place()} for ${time} in ${w.warFor(0)}`;
      return held
        ? say`${siege}, but ${w.realm(1)} held it`
        : say`${siege} and took it from ${w.realm(1)}`;
    },
    (w) => {
      const { held, time } = siegeOf(w);
      return held
        ? say`${w.settlement(0)} in ${w.place()} held out for ${w.realm(1)} when ${w.realm(0)} besieged it for ${time} in ${w.warFor(0)}`
        : say`After a siege of ${time}, ${w.realm(1)} lost ${w.settlement(0)} in ${w.place()} to ${w.realm(0)} in ${w.warFor(0)}`;
    },
    (w) => {
      const { held, time } = siegeOf(w);
      const camp = say`In ${w.warFor(0)}, the army of ${w.realm(0)} lay before ${w.settlement(0)} in ${w.place()} for ${time}`;
      return held
        ? say`${camp} and went home, and ${w.realm(1)} kept the place`
        : say`${camp}, until ${w.realm(1)} gave the place up`;
    },
  ],
  // Realms: who sacked it, then who held it; settlements: the place; the effect: what was lost.
  "settlement-sacked": [
    (w) =>
      say`${w.realm(0)} took ${w.settlement(0)} in ${w.place()} from ${w.realm(1)} in ${w.warFor(0)} and sacked it, destroying ${housesLost(w)}`,
    (w) =>
      say`${w.settlement(0)} in ${w.place()}, which ${w.realm(1)} held, was sacked by the army of ${w.realm(0)} in ${w.warFor(0)}, and ${housesLost(w)} were lost`,
    (w) => {
      const { before, after } = damageOf(w);
      return before < 200 || ofRaiders(w)
        ? null
        : say`In ${w.warFor(0)}, the soldiers of ${w.realm(0)} sacked ${w.settlement(0)} in ${w.place()}, held by ${w.realm(1)}: of about ${roughly(before)} people, about ${roughly(after)} were left`;
    },
    (w) =>
      ofRaiders(w)
        ? say`${w.realm(0)} burned out the raiders of ${w.realm(1)} in ${w.warFor(0)}: ${w.settlement(0)} in ${w.place()} lost ${housesLost(w)}`
        : null,
    (w) =>
      ofRaiders(w)
        ? say`The ships of ${w.realm(1)} burned at their moorings when ${w.realm(0)} took ${w.settlement(0)} in ${w.place()} in ${w.warFor(0)}, and ${housesLost(w)} with them`
        : null,
  ],
  // Settlements: the place; the effect: what was lost; realms: who holds it, when it is a great one.
  fire: [
    (w) =>
      say`A great fire in ${w.settlement(0)} in ${w.place()}${w.realmsTail()} destroyed ${housesLost(w)}`,
    (w) =>
      say`Fire swept through ${w.settlement(0)} in ${w.place()}${w.realmsTail()}, and ${housesLost(w)} burned`,
    (w) => {
      const { share, before } = damageOf(w);
      return share * before < 100
        ? null
        : say`${w.settlement(0)} in ${w.place()}${w.realmsTail()} burned, and about ${roughly(share * before)} people lost their homes`;
    },
    (w) =>
      say`${lostShare(w)} of the houses of ${w.settlement(0)} in ${w.place()}${w.realmsTail()} burned down`,
  ],
  // Settlements: the worst struck, three at most; the effects: what every place lost, in that order.
  flood: [
    (w) =>
      say`${waterOf(w)} flooded ${w.struckPlaces()}${w.realmsTail()} and destroyed ${housesLost(w)}`,
    (w) =>
      say`A flood struck ${w.struckPlaces()}${w.realmsTail()}, where ${waterOf(w)} carried off ${housesLost(w)}`,
    (w) =>
      say`${lostShare(w)} of the houses at ${w.struckPlaces()}${w.realmsTail()} were lost when ${waterOf(w)} rose`,
  ],
  earthquake: [
    (w) =>
      say`An earthquake struck ${w.struckPlaces()}${w.realmsTail()} and destroyed ${housesLost(w)}`,
    (w) => say`The earth shook at ${w.struckPlaces()}${w.realmsTail()}, and ${housesLost(w)} fell`,
    (w) =>
      say`In an earthquake, ${lostShare(w)} of the houses fell at ${w.struckPlaces()}${w.realmsTail()}`,
  ],
  // Subjects: the volcano; settlements: the worst struck, three at most; the effects: what every
  // place lost, then how far the ash fell.
  eruption: [
    (w) => {
      const at = say`${theVolcano(w)} erupted in ${w.place()}${w.realmsTail()}`;
      const ash = `ash fell as far as ${ashOf(w)} km away`;
      return w.e.settlements.length === 0
        ? say`${at}, and its ${ash}`
        : say`When ${at}, ${buried(w)}, and ${ash}`;
    },
    (w) => {
      const from = say`Fire and ash rose from ${theVolcano(w)} in ${w.place()}${w.realmsTail()}`;
      return w.e.settlements.length === 0
        ? say`${from}, and the sky was dark as far as ${ashOf(w)} km away`
        : say`${from}, and ${buried(w)}`;
    },
    (w) =>
      w.e.settlements.length === 0
        ? null
        : say`${theVolcano(w)}, the mountain above ${w.place()}${w.realmsTail()}, burst open, and ${buried(w)}`,
  ],
  // Settlements: the place, then where its trade goes or its newcomers left; the effect: why.
  "quarter-founded": [0, 1, 2].map((i) => (w: Writer) => {
    const f = w.e.effects[0]!;
    return f.kind === "quarter" ? quarterWays(w, f.quarter, f.of)[i]! : null;
  }),
  // Subjects: the ruler; settlements: the place.
  "market-granted": [
    (w) =>
      say`${w.ruler(0)} of ${w.realm(0)} granted ${w.settlement(0)} the market of ${w.place()}`,
    (w) =>
      say`${w.settlement(0)} was given the right to hold the market of ${w.place()} by ${w.ruler(0)} of ${w.realm(0)}`,
    (w) =>
      say`By a charter of ${w.ruler(0)} of ${w.realm(0)}, the market of ${w.place()} was held in ${w.settlement(0)}`,
  ],
  // Settlements: the place; the effect: what it built.
  "walls-raised": [0, 1, 2].map((i) => (w: Writer) => {
    const f = w.e.effects[0]!;
    return f.kind === "walls" ? wallWays(w, f.wall, f.ring, f.replaces)[i]! : null;
  }),
  // Peoples: the people whose trait moved; the effect: the trait and its new value.
  "culture-shifted": [
    (w) => say`From ${w.place()} to their farthest lands, ${w.people(0)}${shiftWords(w)}`,
    (w) => say`Around ${w.place()}, ${w.people(0)}${shiftWords(w)}`,
  ],
  // Peoples: the province's people, then its rulers'; realms: the realm that held it.
  "province-assimilated": [
    (w) =>
      say`In ${w.place()}, ${w.people(0)} took up the ways of ${w.people(1)} under ${w.realm(0)}${lastOfWords(w)}`,
    (w) =>
      say`${w.people(0)} of ${w.place()} became ${w.people(1)}, the people of ${w.realm(0)}${lastOfWords(w)}`,
  ],
  // Settlements: the settlement, under its new name; peoples: who named it.
  "settlement-renamed": [
    (w) =>
      say`${formerName(w)} in ${w.place()} came to be called ${w.settlement(0)} by ${w.people(0)}`,
    (w) =>
      say`In ${w.place()}, ${w.people(0)} renamed ${formerName(w)} as ${w.settlement(0)}, the same name in their own tongue`,
  ],
  // Peoples: the people of the province.
  "province-converted": [
    (w) => say`${w.people(0)} of ${w.place()} turned to ${w.faith(w.e.subjects[0]?.id)}`,
    (w) => say`In ${w.place()}, ${w.people(0)} took up ${w.faith(w.e.subjects[0]?.id)}`,
    (w) =>
      say`${w.faith(w.e.subjects[0]?.id)} spread to ${w.place()}, where ${w.people(0)} took it up`,
    (w) => say`${w.people(0)} of ${w.place()} made ${w.faith(w.e.subjects[0]?.id)} their own`,
    (w) => say`${w.people(0)} of ${w.place()} became followers of ${w.faith(w.e.subjects[0]?.id)}`,
  ],
  // Subjects: the heir, the late ruler, then a regent; realms: the crown that lasts, then the one joined to it.
  "realm-inherited": [
    (w) =>
      say`${onParting(w)} in ${w.place()}, ${w.subject(0)} inherited the crown, and ${w.realm(1)} was joined to ${w.realm(0)}${w.regentClause()}`,
    (w) =>
      say`In ${w.place()}, ${w.realm(1)} and ${w.realm(0)} came under one crown when ${w.subject(0)} succeeded ${w.subject(1)}${w.regentClause()}`,
  ],
  // Subjects: who took the share; realms: the new realm, then the one it was carved from.
  "realm-partitioned": [
    (w) =>
      say`In ${w.place()}, ${w.subject(0)}${youngerSon(w) ? ", a younger son, took his" : " took a"} share of ${w.realm(1)} as ${w.realm(0)}, ruled from ${w.settlement(0)}${w.ofPeople(0, ", a realm of ", false)}`,
    (w) =>
      say`${w.realm(1)} ${youngerSon(w) ? "was divided among the sons of its ruler" : "fell apart when its ruler died"}, and ${w.subject(0)} took ${w.realm(0)} from it, with its seat at ${w.settlement(0)} in ${w.place()}${w.ofPeople(0, ", a realm of ", false)}`,
    (w) =>
      youngerSon(w)
        ? null
        : say`At ${w.settlement(0)} in ${w.place()}, ${w.subject(0)} broke with ${w.realm(1)} and ruled ${w.realm(0)}${w.ofPeople(0, ", a realm of ", false)}`,
  ],
  // Subjects: the ruler, the regent until now, then the new regent if there is one.
  regency: [
    (w) =>
      nextRegent(w.e) < 0
        ? say`In ${w.place()}, ${w.subject(0)} came of age and ruled ${w.realm(0)} without a regent`
        : say`In ${w.place()}, ${w.subject(2)} became regent of ${w.realm(0)} for the ${inPrison(w) ? "captive" : "young"} ${w.subject(0)} after ${w.subject(1)} ${regentDied(w) ? "died" : "had come to a throne elsewhere"}`,
    (w) =>
      nextRegent(w.e) < 0
        ? say`The regency of ${w.subject(1)} over ${w.realm(0)} ended in ${w.place()} as ${w.subject(0)} came of age`
        : regentDied(w)
          ? say`On the death of the regent ${w.subject(1)} in ${w.place()}, ${w.subject(2)} took up the regency of ${w.realm(0)}`
          : say`The regent ${w.subject(1)} now had another realm to rule; ${w.subject(2)} took up the regency of ${w.realm(0)} in ${w.place()}`,
  ],
  "realm-fell": [
    (w) =>
      say`${w.realm(0)}${w.ofPeople(0, ", the realm of ")} came to an end; its last capital was ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`${w.realmPeople(0)} lost ${w.realm(0)}, whose capital had been ${w.settlement(0)} in ${w.place()}`,
    (w) =>
      say`${w.realm(0)} fell, and ${w.realmPeople(0)} no longer ruled from ${w.settlement(0)} in ${w.place()}`,
  ],
};

/** Whether the regency passed on because the regent died, and not for a throne elsewhere. */
const regentDied = (w: Writer): boolean => {
  const c = w.world.society.history.characters.get(w.e.subjects[1]!.id);
  return c === undefined || (c.died >= 0 && c.died <= w.e.year);
};

/** Whether nobody was left of the people that another one broke away from. */
const lastOfPeople = (w: Writer): boolean =>
  w.e.effects.some((x) => x.kind === "people-alive" && !x.alive);

/** ", starting from X" for a revolt in several provinces. */
const startOf = (w: Writer): Piece[] =>
  w.e.provinces.length > 1 ? [", starting from ", w.place()] : [];

/** Which of a peace's two realms had won the war, -1 when neither had or only one is left. */
function winnerOf(w: Writer): number {
  const war = w.world.society.history.wars[w.e.wars[0] ?? -1];
  if (war === undefined || w.e.realms.length < 2) return -1;
  if (war.outcome === "attacker") return w.e.realms.indexOf(war.attacker);
  return war.outcome === "defender" ? w.e.realms.indexOf(war.defender) : -1;
}

/** The realm that a realm learned an innovation from, -1 when the record does not say. */
function teacherOf(w: Writer): number {
  for (const c of w.e.causes) if (c.kind === "condition" && c.code === "contact") return c.realm;
  return -1;
}

/** A succession in the words for how the new ruler came to it, with the regent if there is one. */
function succeeding(
  w: Writer,
  which: number,
  by: Record<"chosen" | "elected" | "born", () => Piece[]>,
): Piece[] {
  if (laidDown(w)) return AFTER_ABDICATION[which % AFTER_ABDICATION.length]!(w);
  const lost = LOST_AWAY[w.out(1)];
  if (lost !== undefined) return AFTER_LOSS[which % AFTER_LOSS.length]!(w, lost);
  const told = noHeir(w.e) ? by.chosen() : electedByLaw(w.e) ? by.elected() : by.born();
  return [...told, w.regentClause()];
}

/** The event of a kind among the causes of an event. */
const causedBy = (w: Writer, type: EventType): HistoryEvent | undefined => {
  for (const c of w.e.causes) {
    const e = c.kind === "event" ? w.world.society.history.events.get(c.event) : undefined;
    if (e?.type === type) return e;
  }
  return undefined;
};

/** Whether the ruler before laid down the crown, and lives on. */
const laidDown = (w: Writer): boolean => causedBy(w, "abdication") !== undefined;

/** Successions after a ruler who laid down the crown. */
const AFTER_ABDICATION: readonly ((w: Writer) => Piece[])[] = [
  (w) =>
    say`In ${w.place()}, ${w.heir()} took up the crown of ${w.realm(0)} that ${w.ruler(1)} had laid down`,
  (w) => say`${w.ruler(1)} saw ${w.heir()} crowned in ${w.place()} as ruler of ${w.realm(0)}`,
  (w) =>
    say`${w.realm(0)} passed in ${w.place()} from a living ruler to the next: ${w.ruler(0)} followed ${w.late()}`,
];

/** How a ruler was lost far from the seat, after "had". */
const LOST_AWAY: Partial<Record<Reign["out"], string>> = {
  battle: "fallen in battle",
  sea: "drowned at sea",
  captivity: "died a prisoner",
};

/** Successions after a ruler who was lost far from the seat. */
const AFTER_LOSS: readonly ((w: Writer, lost: string) => Piece[])[] = [
  (w, lost) =>
    say`Word came to ${w.place()} that ${w.ruler(1)} had ${lost}, and ${w.heir()} was made ruler of ${w.realm(0)}${w.regentClause()}`,
  (w, lost) =>
    say`${w.ruler(1)} had ${lost}, and in ${w.place()} ${w.realm(0)} passed to ${w.heir()}${w.regentClause()}`,
  (w, lost) =>
    say`${w.heir()} was crowned in ${w.place()} as ruler of ${w.realm(0)}, for ${w.ruler(1)} had ${lost}${w.regentClause()}`,
];

/** Whether the ruler an event is about sat in another realm's prison. */
const inPrison = (w: Writer): boolean => causedBy(w, "ruler-captured") !== undefined;

/** Whether a province was given for the freedom of a ruler. */
const forRuler = (w: Writer): boolean => inPrison(w);

/** How a ruler came free: two ways of telling each. */
function freedTold(w: Writer, which: 0 | 1): Piece[] {
  const taken = causedBy(w, "ruler-captured");
  const [own, captor] = taken?.realms ?? [];
  const home = w.realm(w.e.realms.indexOf(own ?? -1));
  const from = w.realm(w.e.realms.indexOf(captor ?? -1));
  const n = w.e.year - (taken?.year ?? w.e.year);
  const after = n < 1 ? "after some months" : `after ${years(n)}`;
  const either = (a: Piece[], b: Piece[]): Piece[] => (which === 0 ? a : b);
  const how = w.e.causes[0]!;
  if (how.kind === "condition") {
    if (how.code === "ransom") {
      const price = `what it earned in ${years(Math.max(1, how.value))}`;
      return either(
        say`${home} paid ${from} ${price}, and ${after} ${w.ruler(0)} came home to ${w.place()}`,
        say`${w.ruler(0)} was ransomed from ${from} ${after} and ruled ${home} from ${w.place()} again; it had cost the realm ${price}`,
      );
    }
    if (how.code === "escape")
      return either(
        say`${w.ruler(0)} escaped from ${from} ${after} and ruled ${home} from ${w.place()} again`,
        say`One night ${w.ruler(0)} slipped out of a prison of ${from}, and ${after} ${home} had its ruler back in ${w.place()}`,
      );
    return either(
      say`${from} let ${w.ruler(0)} go home to ${w.place()} ${after}: ${home} had never been able to pay`,
      say`${after} in the hands of ${from}, ${w.ruler(0)} was sent back to ${w.place()} for nothing, and ruled ${home} again`,
    );
  }
  const type = w.world.society.history.events.get(how.event)?.type;
  if (type === "province-transferred")
    return either(
      say`${from} had its province and let ${w.ruler(0)} go: ${after}, ${home} had its ruler back in ${w.place()}`,
      say`${w.ruler(0)} came home to ${w.place()} ${after}, for ${home} had given ${from} land`,
    );
  if (type === "peace")
    return either(
      say`The peace set ${w.ruler(0)} free: ${from} sent the ruler of ${home} home to ${w.place()} ${after}`,
      say`${w.ruler(0)} came home to ${w.place()} with the peace, ${after} as a prisoner of ${from}, and ruled ${home} again`,
    );
  if (type === "realm-fell")
    return w.e.realms.includes(own ?? -1)
      ? either(
          say`Nobody was left to hold ${w.ruler(0)}, whose captors had lost their realm: ${after}, ${home} had its ruler back in ${w.place()}`,
          say`${w.ruler(0)} walked home to ${w.place()} ${after} when the realm of the captors fell, and ruled ${home} again`,
        )
      : either(
          say`${from} let ${w.subject(0)} go in ${w.place()} ${after}: there was no realm left to pay for its ruler`,
          say`${w.subject(0)} left the prison of ${from} in ${w.place()} ${after}, with no realm to go back to`,
        );
  return either(
    say`${from} had no more use for ${w.ruler(0)}, whose throne in ${home} somebody else had taken, and opened the prison in ${w.place()} ${after}`,
    say`${w.ruler(0)} was let go in ${w.place()} ${after}, for ${home} had another ruler and would pay ${from} nothing`,
  );
}

/** "On the death of X", or "When X laid down the crown". */
const onParting = (w: Writer): Piece[] =>
  laidDown(w)
    ? say`When ${w.subject(1)} laid down the crown`
    : say`On the death of ${w.subject(1)}`;

/** Whether a usurper had the ruler killed. */
const byMurder = (w: Writer): boolean => causedBy(w, "murder") !== undefined;

/** How an accident is told, by its cause: two ways each. Subject 0 is the ruler. */
const ACCIDENTS: Partial<Record<ConditionCode, readonly [Wording, Wording]>> = {
  hunting: [
    (w) => say`${w.ruler(0)}, ruler of ${w.realm(0)}, was killed on a hunt in ${w.place()}`,
    (w) =>
      say`A hunt in ${w.place()} ended with the death of ${w.ruler(0)}, who ruled ${w.realm(0)}`,
  ],
  riding: [
    (w) =>
      say`In ${w.place()}, ${w.ruler(0)} fell from the saddle and died, ruler of ${w.realm(0)}${forYears(w)}`,
    (w) => say`A horse threw ${w.ruler(0)}, ruler of ${w.realm(0)}, in ${w.place()}`,
  ],
  ford: [
    (w) =>
      say`${w.ruler(0)}, ruler of ${w.realm(0)}, drowned in ${riverOf(w)} at a ford in ${w.place()}`,
    (w) =>
      say`In ${w.place()}, ${riverOf(w)} tore ${w.ruler(0)} from the horse and drowned the ruler of ${w.realm(0)}`,
  ],
  "thin-ice": [
    (w) => say`The ice broke under ${w.ruler(0)}, ruler of ${w.realm(0)}, in ${w.place()}`,
    (w) =>
      say`${w.ruler(0)}, who ruled ${w.realm(0)}, went through the ice in ${w.place()} and was lost`,
  ],
  "steep-paths": [
    (w) =>
      say`${w.ruler(0)}, ruler of ${w.realm(0)}, fell from a path in the hills of ${w.place()} and died`,
    (w) =>
      say`On the road through the hills of ${w.place()}, ${w.realm(0)} lost its ruler ${w.ruler(0)} to a fall`,
  ],
  feasting: [
    (w) => say`${w.ruler(0)}, ruler of ${w.realm(0)}, choked at a feast in ${w.place()}`,
    (w) =>
      say`A feast in ${w.place()} was the last of ${w.ruler(0)}, who had ruled ${w.realm(0)}${forYears(w)}`,
  ],
  "storm-at-sea": [
    (w) =>
      say`${w.ruler(0)}, ruler of ${w.realm(0)}, set out from ${w.place()} for the war across the sea, and a storm sank the ship`,
    (w) =>
      say`The ship that ${w.ruler(0)} of ${w.realm(0)} had taken from ${w.place()} to the war never reached the other shore`,
  ],
  "palace-stairs": [
    (w) =>
      say`${w.ruler(0)}, ruler of ${w.realm(0)}, fell on the stairs of the palace in ${w.place()} and never woke`,
    (w) =>
      say`In ${w.place()}, ${w.ruler(0)} of ${w.realm(0)} was found at the foot of the palace stairs, dead of a fall`,
  ],
};

const accidentTold = (w: Writer, which: 0 | 1): Piece[] | null => {
  const cause = w.e.causes.find((c) => c.kind === "condition");
  const told = cause === undefined ? undefined : ACCIDENTS[cause.code];
  return (
    told?.[which](w) ??
    say`${w.ruler(0)}, ruler of ${w.realm(0)}, died by an accident in ${w.place()}`
  );
};

const riverOf = (w: Writer): Piece => {
  const cause = w.e.causes[0];
  return w.river(cause?.kind === "condition" ? cause.value : -1);
};

/** " for N years", of the first subject's reign, or nothing for less than two. */
const forYears = (w: Writer): string => {
  const n = w.reignYears(0);
  return n < 2 ? "" : ` for ${years(n)}`;
};

/** Where a ruler who laid down the crown went: " and went to M", when there was a monastery. */
const intoMonastery = (w: Writer): Piece[] =>
  w.e.subjects[1]?.kind === "landmark"
    ? say` and went to live among the monks of ${w.landmark(1)}`
    : say` and lived on far from the court`;

/** Whether a succession found no heir and the realm took a new ruler. */
const noHeir = (e: HistoryEvent): boolean =>
  e.causes.some((c) => c.kind === "condition" && c.code === "no-heir");

/** Whether a succession followed an elective law. */
const electedByLaw = (e: HistoryEvent): boolean =>
  e.causes.some(
    (c) => c.kind === "condition" && c.code === "law" && SUCCESSION_LAWS[c.value] === "elective",
  );

/** The regent a `regency` event hands over to, -1 when the regency ends. */
const nextRegent = (e: HistoryEvent): number => {
  for (const effect of e.effects) if (effect.kind === "regent") return effect.character;
  return -1;
};

/** Whether a `province-transferred` event is a sale (its subject is the treaty), not a dowry. */
const sold = (w: Writer): boolean => w.e.subjects[0]?.kind === "treaty";

/** How each innovation is done: "built" and "build" a watermill, "used" and "use" the compass. */
const INNOVATION_VERBS: Record<string, readonly [string, string]> = {
  watermill: ["built", "build"],
  windmill: ["built", "build"],
  "stone-castle": ["built", "build"],
  bastion: ["built", "build"],
  cog: ["built", "build"],
  carrack: ["built", "build"],
  "three-field": ["practised", "practise"],
  "mounted-warfare": ["practised", "practise"],
  glassblowing: ["practised", "practise"],
  "silk-weaving": ["practised", "practise"],
  "sugar-refining": ["practised", "practise"],
  papermaking: ["practised", "practise"],
  porcelain: ["made", "make"],
};

/** The innovation of the event's `innovation` effect: its phrase, and its verb done and to do. */
function innovationWords(w: Writer): { phrase: string; done: string; act: string } {
  const f = w.e.effects.find((x) => x.kind === "innovation");
  const def = f !== undefined && f.kind === "innovation" ? INNOVATIONS[f.innovation] : undefined;
  if (def === undefined) return { phrase: "a new craft", done: "used", act: "use" };
  const [done, act] = INNOVATION_VERBS[def.id] ?? ["used", "use"];
  return { phrase: def.phrase, done, act };
}

/** The landmark that is the event's first subject, by name. */
function landmarkName(w: Writer): string {
  return w.landmark(w.e.subjects[0]?.kind === "landmark" ? w.e.subjects[0].id : undefined);
}

/** A link to the first book among the event's subjects. */
const bookOf = (w: Writer): Piece[] =>
  w.link("book", w.e.subjects.find((s) => s.kind === "book")?.id, "a book");

const treasureIn = (w: Writer): Treasure | undefined =>
  w.world.society.history.treasures[w.e.subjects.find((s) => s.kind === "treasure")?.id ?? -1];

/** "the sword Oruva", its name a link. */
function treasureOf(w: Writer): Piece[] {
  const t = treasureIn(w);
  return t === undefined
    ? ["a treasure"]
    : [`the ${treasureWord(t)} `, w.link("treasure", t.id, "a treasure")];
}

/** Which event a treasure's event goes back to. */
const backTo = (w: Writer): HistoryEvent | undefined => {
  const c = w.e.causes.find((x) => x.kind === "event");
  return c?.kind === "event" ? w.world.society.history.events.get(c.event) : undefined;
};

/** ", and brought to <seat>" where a treasure went on from the place of its event. */
const broughtOn = (w: Writer, lead: string): Piece[] =>
  w.e.settlements.length > 1 ? [lead, w.settlement(1)] : [];

function madeTold(w: Writer, which: 0 | 1): Piece[] {
  const t = treasureIn(w);
  const name = w.link("treasure", t?.id ?? -1, "a treasure");
  const word = t === undefined ? "treasure" : treasureWord(t);
  const court = w.e.realms.length > 0 ? ["the court of ", w.realm(0)] : ["whoever would have it"];
  const either = (a: Piece[], b: Piece[]): Piece[] => (which === 0 ? a : b);
  switch (t?.kind) {
    case "crown":
      return either(
        say`Goldsmiths at ${inPlace(w)}, made a crown for the rulers of ${w.realm(0)}: ${name}`,
        say`The crown ${name} was made at ${inPlace(w)}, for the rulers of ${w.realm(0)}`,
      );
    case "sword":
      return t.about !== null
        ? either(
            say`After the war, a sword was forged at ${inPlace(w)}, for ${w.ruler(1)} of ${w.realm(0)}: ${name}`,
            say`The sword that ${w.ruler(1)} had carried to victory for ${w.realm(0)} was hung up at ${inPlace(w)}, under a name of its own: ${name}`,
          )
        : either(
            say`The smiths of ${inPlace(w)}, forged the sword ${name} for ${court}${broughtOn(w, " at ")}`,
            say`No better sword was ever forged at ${inPlace(w)}, than ${name}, and ${court} had it${broughtOn(w, " at ")}`,
          );
    case "staff":
      return either(
        say`The staff of ${w.subject(1)}, ${name}, was kept at ${inPlace(w)}${w.realmsTail()}, where the faith had begun`,
        say`At ${inPlace(w)}${w.realmsTail()}, the faithful kept the staff of ${w.subject(1)}: ${name}`,
      );
    case "jewel":
      return either(
        say`A ${word} greater than any before was found near ${inPlace(w)}; it was called ${name}, and went to ${court}${broughtOn(w, " at ")}`,
        say`The land around ${inPlace(w)}, gave up the ${word} ${name}, and ${court} had it${broughtOn(w, " at ")}`,
      );
    default:
      return either(
        say`The masters of ${inPlace(w)}, made the ${word} ${name} for ${court}${broughtOn(w, " at ")}`,
        say`Nothing finer ever left the workshops of ${inPlace(w)}, than the ${word} ${name}, made for ${court}${broughtOn(w, " at ")}`,
      );
  }
}

function takenTold(w: Writer, which: 0 | 1): Piece[] {
  const it = treasureOf(w);
  const cause = backTo(w)?.type;
  const either = (a: Piece[], b: Piece[]): Piece[] => (which === 0 ? a : b);
  const home = broughtOn(w, " to ");
  const from = w.e.realms.length > 1 ? [" from ", w.realm(1)] : [];
  if (cause === "settlement-sacked")
    return either(
      say`The army of ${w.realm(0)} sacked ${inPlace(w)}, and carried ${it} off${from}${home}`,
      say`Among what ${w.realm(0)} took${from} in the sack of ${inPlace(w)}, was ${it}, which went${home}`,
    );
  if (cause === "raid")
    return either(
      say`Raiders of ${w.realm(0)} carried ${it} off${from}, out of ${inPlace(w)},${home}`,
      say`${it} was in the bags of the raiders when they rode off from ${inPlace(w)}: ${w.realm(0)} had it${from}, and brought it${home}`,
    );
  if (cause === "province-conquered")
    return either(
      say`${w.realm(0)} had won ${inPlace(w)}${from}, and had ${it} brought from there${home}`,
      say`${it} did not stay at ${inPlace(w)}, when ${w.realm(0)} won the town${from}: it was sent${home}`,
    );
  const faith = w.faith(w.e.subjects[1]?.id);
  const lord = w.e.realms.length > 0 ? w.realm(0) : "the town";
  return either(
    say`When ${inPlace(w)}, turned away from ${faith}, ${lord} took ${it} out of its house of worship${home}`,
    say`${it} had belonged to ${faith} at ${inPlace(w)}; now that others prayed there, ${lord} had it${home === undefined ? "" : home}`,
  );
}

function givenTold(w: Writer, which: 0 | 1): Piece[] {
  const it = treasureOf(w);
  const cause = backTo(w)?.type;
  const either = (a: Piece[], b: Piece[]): Piece[] => (which === 0 ? a : b);
  const at = inPlace(w);
  const old = w.e.settlements.length > 1 ? [" from ", w.settlement(1)] : [];
  if (cause === "royal-marriage")
    return either(
      say`${w.subject(1)} of ${w.realm(1)} came to her wedding with ${it}: she brought it${old} to ${w.realm(0)}, at ${at}`,
      say`Among what the bride ${w.subject(1)} of ${w.realm(1)} brought${old} to ${at}, was ${it}: from now on ${w.realm(0)} had it`,
    );
  if (cause === "ruler-freed")
    return either(
      say`Silver was not enough for ${w.subject(1)}: ${w.realm(1)} sent ${it}${old} to ${w.realm(0)}, at ${at}, as well`,
      say`${it} was part of what ${w.realm(1)} paid for ${w.subject(1)}: it went${old} to ${w.realm(0)}, at ${at}`,
    );
  const faith = w.faith(w.e.subjects.find((s) => s.kind === "religion")?.id);
  if (cause !== undefined)
    return either(
      say`The last faithful carried ${it}${old} to ${at}, where people still kept to ${faith}${w.realmsTail(" in ", " in ")}`,
      say`${it} was saved for ${faith}: it was brought${old} to ${at}${w.realmsTail(" in ", " in ")}`,
    );
  return either(
    say`${w.subject(1)} of ${w.realm(0)} gave ${it}${old} to the house of worship of ${faith} at ${at}`,
    say`Out of piety, ${w.subject(1)}, ruler of ${w.realm(0)}, laid down ${it}${old} before the gods of ${faith} at ${at}`,
  );
}

function lostTold(w: Writer, which: 0 | 1): Piece[] {
  const it = treasureOf(w);
  const t = treasureIn(w);
  const cause = backTo(w)?.type;
  const broken = t !== undefined && t.ended === w.e.id;
  const at = [inPlace(w), w.realmsTail()];
  const either = (a: Piece[], b: Piece[]): Piece[] => (which === 0 ? a : b);
  if (cause === "succession")
    return either(
      say`${w.ruler(1)} was buried at ${at} with ${it}`,
      say`They laid ${it} beside ${w.ruler(1)} in the grave at ${at}`,
    );
  if (cause === "settlement-abandoned")
    return either(
      say`${it} was left behind at ${at} when the last people went away`,
      say`Nobody took ${it} along when ${at}, was given up`,
    );
  if (broken) {
    const end = t.kind === "robe" ? "burned" : "broke";
    if (cause === "settlement-sacked")
      return either(
        say`${it} ${end} in the sack of ${at}`,
        say`Soldiers who did not know what it was destroyed ${it} at ${at}`,
      );
    return either(
      say`${it} ${end} at ${at}, and nothing of it was left`,
      say`That was the end of ${it}, too: it ${end} at ${at}`,
    );
  }
  if (cause === "settlement-sacked")
    return either(
      say`With the enemy in the streets, ${it} was buried in haste at ${at}, and whoever knew the place did not live to tell`,
      say`${it} was hidden from the enemy at ${at} so well that nobody found it again`,
    );
  return either(
    say`${it} was lost under the ruins at ${at}`,
    say`Nobody could find ${it} again in what was left of ${at}`,
  );
}

function foundTold(w: Writer, which: 0 | 1): Piece[] {
  const it = treasureOf(w);
  const before = backTo(w);
  const n = w.e.year - (before?.year ?? w.e.year);
  const either = (a: Piece[], b: Piece[]): Piece[] => (which === 0 ? a : b);
  const at = [inPlace(w), w.realmsTail()];
  const on = broughtOn(w, "; it was brought to ");
  if (before?.type === "treasure-stolen") {
    const from = w.link("settlement", before.settlements[0], "another town");
    return either(
      say`${it}, stolen from ${from} ${years(n)} before, was seen on the market of ${at}${on}`,
      say`A merchant at ${at}, tried to sell ${it}, which thieves had taken from ${from} ${years(n)} earlier${on}`,
    );
  }
  return either(
    say`A plough turned up ${it} at ${at}: it had been in the ground for ${years(n)}${on}`,
    say`After ${years(n)} in the ground, ${it} was found by people digging a well at ${at}${on}`,
  );
}

/** How many copies of books the event destroyed, and how many of them were the last. */
function libraryLoss(w: Writer): { burned: number; lost: number } {
  const f = w.e.effects.find((x) => x.kind === "books");
  return { burned: f?.burned ?? 1, lost: f?.lost.length ?? 0 };
}

const booksLost = (w: Writer): string => counted(libraryLoss(w).burned, "book", "books");

/** ", and nobody else had a copy of A, B or C" when some of the copies were the last. */
function lastCopies(w: Writer): Piece[] {
  const { lost } = libraryLoss(w);
  if (lost === 0) return [];
  const named = w.e.subjects.map((s) => w.link("book", s.id, "a book"));
  const more = lost - named.length;
  const list = more > 0 ? [...named, [`${inWords(more)} more`]] : named;
  return [", and nobody else had a copy of ", ...joinList(list, "or")];
}

/** ", with N other books" after the one that is named. */
function othersLost(w: Writer): string {
  const others = libraryLoss(w).burned - 1;
  return others === 0 ? "" : `, with ${counted(others, "other book", "other books")}`;
}

/** The landmark that is the event's first subject. */
function landmarkOf(w: Writer) {
  const s = w.e.subjects[0];
  return s?.kind === "landmark" ? w.world.society.history.landmarks[s.id] : undefined;
}

/** " between <province> and <province>" for a canal. */
function canalSite(w: Writer): Piece[] | null {
  const far = w.e.provinces[1];
  return landmarkOf(w)?.kind === "canal" && far !== undefined
    ? [" between ", w.place(), " and ", w.link("province", far, "the next province")]
    : null;
}

/** " at <town>, in <province>" for a landmark in a settlement, " in <province>" for one in open country. */
function landmarkSite(w: Writer): Piece[] {
  const canal = canalSite(w);
  if (canal !== null) return canal;
  return w.e.settlements.length > 0
    ? [" at ", w.settlement(0), ", in ", w.place()]
    : [" in ", w.place()];
}

/**
 * The site between a landmark's name and its verb: ", at <town> in <province>," for one in a
 * settlement, " in <province>" for one in open country.
 */
function landmarkAside(w: Writer): Piece[] {
  const canal = canalSite(w);
  if (canal !== null) return canal;
  return w.e.settlements.length > 0
    ? [", at ", w.settlement(0), " in ", w.place(), ","]
    : [" in ", w.place()];
}

/**
 * " at <town>" for a landmark in a settlement, " to <province>" for a canal, else nothing (the
 * province is named already).
 */
function atTown(w: Writer): Piece[] {
  if (canalSite(w) !== null)
    return [" to ", w.link("province", w.e.provinces[1]!, "the next province")];
  return w.e.settlements.length > 0 ? [" at ", w.settlement(0)] : [];
}

/** The verb for the landmark: `plural` for Standing Stones and Walls, `one` for the rest. */
function landmarkVerb(w: Writer, one: string, plural: string): string {
  const kind = landmarkOf(w)?.kind;
  return kind !== undefined && pluralLandmark(kind) ? plural : one;
}

/** " was <done>" or " were <done>", as the landmark's name agrees. */
function landmarkWas(w: Writer, done: string): string {
  return `${landmarkVerb(w, " was", " were")} ${done}`;
}

/** How a landmark came to harm: " when <realm> sacked the place"; null for one that fell into disrepair. */
function harmOf(w: Writer): Piece[] | null {
  const cause = w.e.causes[0];
  const blow =
    cause?.kind === "event" ? w.world.society.history.events.get(cause.event)?.type : undefined;
  switch (blow) {
    case "settlement-sacked":
      return [" when ", w.realm(0), " sacked the place"];
    case "siege":
      return [" in the siege by ", w.realm(0)];
    case "fire":
      return [" in a great fire"];
    case "earthquake":
      return [" by an earthquake"];
    case "eruption":
      return [" under falling ash"];
    case "flood":
      return [" by a flood"];
    default:
      return w.e.realms.length > 0 ? [" when ", w.realm(0), " took the province"] : null;
  }
}

/** What broke a dike or cut an aqueduct, where the sea or an enemy did. */
function brokeOf(w: Writer): Piece[] | null {
  const { events, landmarks } = w.world.society.history;
  const { causes, realms, subjects } = w.e;
  const kind = landmarks[subjects[0]?.id ?? -1]?.kind;
  const [cause] = causes;
  const blow = cause?.kind === "event" ? events.get(cause.event)?.type : undefined;
  if (kind === "dike" && blow === "flood") return ["the sea broke through"];
  const isTaken = blow === "siege" || blow === "settlement-sacked";
  return kind === "aqueduct" && isTaken && realms.length > 0 ? [w.realm(0), " cut"] : null;
}

/** Whether the land of the event still gives what its war was fought for. */
function hasPrize(w: Writer): boolean {
  const { world, e } = w;
  const good = world.society.history.wars[e.wars[0] ?? -1]?.good ?? -1;
  return good >= 0 && landGives(world, good, e.province, e.year);
}

/** Why a statue was pulled down: for the town it stood in, or for the throne of whoever it showed. */
function pulledFor(w: Writer): "town" | "throne" | "faith" | null {
  const cause = w.e.causes[0];
  if (w.e.realms.length === 0 || cause?.kind !== "event") return null;
  const { type } = w.world.society.history.events.get(cause.event)!;
  if (w.e.causes[1]?.kind === "condition" && w.e.causes[1].code === "faith-asks") return "faith";
  return type === "usurpation" ? "throne" : "town";
}

/** ", in memory of <ruler>" for a tomb, else nothing. */
function inMemory(w: Writer): string {
  const l = w.world.society.history.landmarks[w.e.subjects[0]?.id ?? -1];
  const ruler = w.e.subjects[1];
  return l?.kind === "tomb" && ruler?.kind === "character"
    ? `, in memory of ${w.person(ruler.id)}`
    : "";
}

/** What a people became when a trait moved into its band: little, some or much of it. */
const SHIFT: Record<CultureTrait, readonly [string, string, string]> = {
  // The middle band reads the same whichever way the trait moved into it.
  seafaring: [
    " kept away from the sea",
    " put to sea only now and then",
    " became a seafaring people",
  ],
  martial: [" turned away from war", " fought only when they had to", " became a warlike people"],
  mercantile: [
    " gave up most of their trade",
    " traded only now and then",
    " became a people of traders",
  ],
};

function shiftWords(w: Writer): string {
  const f = w.e.effects.find((x) => x.kind === "culture");
  return f === undefined || f.kind !== "culture"
    ? " changed their ways"
    : SHIFT[f.trait][bandAt(f.value) as 0 | 1 | 2];
}

/** ", and no province of theirs was left" when the event ended the first people. */
function lastOfWords(w: Writer): string {
  const ended = w.e.effects.some((x) => x.kind === "people-alive" && !x.alive);
  return ended ? ", and no province of theirs was left" : "";
}

/** The name a renamed settlement went by before the event, as plain text. */
function formerName(w: Writer): string {
  const s = w.world.society.history.settlements[w.e.settlements[0] ?? -1];
  const f = w.e.effects.find((x) => x.kind === "settlement-name");
  if (s === undefined || f === undefined || f.kind !== "settlement-name") return "the town";
  const i = s.names.findIndex((n) => n.nameId === f.name);
  const before = i > 0 ? s.names[i - 1]!.nameId : s.nameId;
  return w.world.society.names[before]?.text ?? "the town";
}

/** Shares of the known world's people an epidemic killed, in words, the largest first. */
const SHARES: readonly (readonly [number, string])[] = [
  [9 / 10, "nine tenths"],
  [3 / 4, "three quarters"],
  [2 / 3, "two thirds"],
  [1 / 2, "half"],
  [2 / 5, "two fifths"],
  [1 / 3, "a third"],
  [1 / 4, "a quarter"],
  [1 / 5, "a fifth"],
  [1 / 6, "a sixth"],
  [1 / 8, "an eighth"],
  [1 / 10, "a tenth"],
  [1 / 20, "one in twenty"],
];

/** The nearest share that has a name: 0.31 is "a third". */
function shareSaid(share: number): string {
  let best = SHARES[0]!;
  let off = Infinity;
  for (const s of SHARES) {
    const ratio = share > s[0] ? share / s[0] : s[0] / share;
    if (ratio < off) [best, off] = [s, ratio];
  }
  return best[1];
}

/** What an event destroyed of its first settlement, the worst struck. */
function damageOf(w: Writer): { share: number; before: number; after: number } {
  for (const f of w.e.effects) if (f.kind === "damage") return f;
  return { share: 0.1, before: 0, after: 0 };
}

/** How long a hunger lasted ("a year", "five years") and about how many people it cost ("12,000"). */
function hungerOf(w: Writer): { time: string; lost: string } {
  for (const f of w.e.effects) {
    if (f.kind !== "hunger") continue;
    return { time: f.years === 1 ? "a year" : years(f.years), lost: roughly(f.lost) };
  }
  return { time: "a year", lost: "many" };
}

/** Whether every people of the event lives from its herds. */
const allHerd = (w: Writer): boolean => w.e.peoples.every((_, i) => livesFrom(w, i) === "herding");

/** The volcano of an eruption, by its name. */
const theVolcano = (w: Writer): Piece[] => w.volcano(w.e.subjects[0]!.id);

/** What an eruption did to the places near it: "A, B and two other places were buried". */
function buried(w: Writer): Piece[] {
  const places = w.struckPlaces(false);
  const one = w.e.effects.filter((f) => f.kind === "damage").length === 1;
  return damageOf(w).share >= 0.9
    ? one
      ? say`${places} was buried in ash`
      : say`${places} were struck, the worst of them buried in ash`
    : say`${lostShare(w)} of the houses fell at ${places}`;
}

/** How far the ash of an eruption fell, km, to the nearest ten. */
function ashOf(w: Writer): string {
  for (const f of w.e.effects)
    if (f.kind === "eruption") return String(Math.round(f.ash / 10) * 10);
  return "many";
}

/** The smallest share with a name that is not less: "up to a third" for 0.27. */
function shareAtMost(share: number): string {
  let least = "all";
  for (const [size, said] of SHARES) if (size >= share - 0.005) least = said;
  return least;
}

/** "about a third", "up to a third" when several places were struck: the share of the worst struck. */
function lostShare(w: Writer): string {
  const { share } = damageOf(w);
  return w.e.effects.length > 1 ? `up to ${shareAtMost(share)}` : `about ${shareSaid(share)}`;
}

/** "about a third of its houses", "up to half of their houses". */
const housesLost = (w: Writer): string =>
  `${lostShare(w)} of ${w.e.effects.length > 1 ? "their" : "its"} houses`;

/** The colony that breaks free: "the colony of <harbour> around <seat> in <province>". */
const colony = (w: Writer): Piece[] =>
  say`the colony ${w.e.settlements.length > 1 ? say`of ${w.settlement(1)} ` : ""}around ${w.settlement(0)} in ${w.place()}`;

/** The way of life of the people of the event's `i`th realm. */
function livesFrom(w: Writer, i: number): Way | undefined {
  const { history, peoples } = w.world.society;
  return peoples[history.realms[w.e.realms[i] ?? -1]?.people ?? -1]?.culture.subsistence;
}

/** How many soldiers a realm hired: "2,400". */
function menHired(w: Writer): string {
  for (const f of w.e.effects) if (f.kind === "hired") return roughly(f.men);
  return "300";
}

/** How long a feud lasted and how many died in it: "12 years", "about 240". */
function feudOf(w: Writer): { time: string; lost: string } {
  for (const f of w.e.effects)
    if (f.kind === "feud")
      return {
        time: counted(f.years, "year", "years"),
        lost: f.lost < 20 ? String(Math.max(2, f.lost)) : `about ${roughly(f.lost)}`,
      };
  return { time: "some years", lost: "a few" };
}

/** The share of its last settlement that a feud burned, "half"; null when nothing burned. */
function struckShare(w: Writer): string | null {
  for (const f of w.e.effects) if (f.kind === "damage") return shareSaid(f.share);
  return null;
}

/** What a feud burned, if anything: `before` "about half of <settlement>" `after`. */
function feudFire(w: Writer, before: string, after: string): Piece[] {
  const share = struckShare(w);
  return share === null ? [] : say`${before}about ${share} of ${w.settlement(1)}${after}`;
}

/** The land of an event and the realm that holds it, if any: "<province> in <realm>". */
const heldLand = (w: Writer): Piece[] =>
  w.e.realms.length > 0 ? say`${w.place()} in ${w.realm(0)}` : w.place();

/** How raiders come: on horseback, by ship, or on foot, when nobody paid them for their last war. */
const RAIDERS = {
  land: { band: "riders", they: "they", men: "riders", went: "rode into", from: "" },
  sea: {
    band: "ships",
    they: "their crews",
    men: "crews",
    went: "landed in",
    from: " from the sea",
  },
  unpaid: {
    band: "unpaid soldiers",
    they: "they",
    men: "unpaid soldiers",
    went: "marched into",
    from: "",
  },
} as const;

const raiders = (w: Writer): (typeof RAIDERS)[keyof typeof RAIDERS] =>
  RAIDERS[
    w.e.causes.some((c) => c.kind === "condition" && c.code === "raid-by-sea")
      ? "sea"
      : w.e.causes.some((c) => c.kind === "condition" && c.code === "debt")
        ? "unpaid"
        : "land"
  ];

/** Where raiders came: "<province> in <realm>", or "<province>, home of <people>" and `closing`. */
const raided = (w: Writer, closing = ""): Piece[] =>
  w.e.realms.length > 1
    ? say`${w.place()} in ${w.realm(1)}`
    : say`${w.place()}, home of ${w.people(1)}${closing}`;

/** How each rare good comes to light in a land, how people get it, and how it is said to run out. */
const SOURCE_WORDS: Partial<Record<Good, { found: string; work: string; end?: string }>> = {
  dyes: { found: "Plants for dyes were found to grow well", work: "grow plants for dyes" },
  spices: { found: "Spice trees were found", work: "gather spices" },
  incense: { found: "Trees with sweet resin were found", work: "gather incense" },
  ivory: {
    found: "Hunters came upon beasts with great tusks",
    work: "hunt for ivory",
    end: "Hunters found no more ivory in",
  },
  amber: {
    found: "Amber was found on the shore",
    work: "gather amber on the shore",
    end: "The sea washed no more amber ashore in",
  },
  pearls: {
    found: "Pearls were found",
    work: "dive for pearls",
    end: "The pearl beds lay empty in",
  },
  gems: { found: "Gems were found", work: "dig for gems", end: "The last gem mines closed in" },
  tea: { found: "Tea was found to grow well", work: "grow tea" },
  silver: {
    found: "Silver was found",
    work: "mine silver",
    end: "The last silver mines closed in",
  },
};

/** The good of the source an event is about, and what is said of it. */
function sourceOf(w: Writer): { good: Good; found: string; work: string; end: string } {
  const f = w.e.effects.find((x) => x.kind === "source");
  const source = w.world.society.history.sources[f?.kind === "source" ? f.source : -1];
  const good = source?.good ?? "gems";
  const words = SOURCE_WORDS[good] ?? { found: `Merchants found ${good}`, work: `sell ${good}` };
  return { good, end: `No more ${good} came from`, ...words };
}

/** The great road that an event is about, its good, and how many markets are on it then. */
function roadOf(w: Writer): { link: Piece; good: string; markets: string } {
  const f = w.e.effects[0]!;
  const id = f.kind === "road" ? f.road : -1;
  const road = w.world.society.history.roads[id];
  return {
    link: w.link("road", id, "the great road"),
    good: road?.good ?? "goods",
    markets: inWords(road === undefined ? 4 : roadCourse(road, w.e.year).stops.length),
  };
}

/** What was a secret until an event: "silk weaving". */
function secretOf(w: Writer): string {
  const f = w.e.effects[0]!;
  return INNOVATIONS[f.kind === "secret" ? f.innovation : -1]?.phrase ?? "a craft";
}

/** The craft that an event is about: its good and the words for it. */
function craftOf(w: Writer): CraftWords & { good: Good | "wares" } {
  const f = w.e.effects.find((x) => x.kind === "craft");
  const good = w.world.society.history.crafts[f?.kind === "craft" ? f.craft : -1]?.good;
  return { good: good ?? "wares", ...craftWords(good) };
}

/** ", home of the Gankies", or nothing for a land where nobody lives. */
const homeOf = (w: Writer): Piece[] =>
  w.e.peoples.length > 0 ? say`, home of ${w.people(0)}` : [];
/** Those who live where a rare good is: "In the Ganki Empire, the Gankies of Neduchu". */
const sourcePeople = (w: Writer): Piece[] =>
  say`${w.realmsTail("In ", "In ", ", ")}${w.e.peoples.length > 0 ? say`${w.people(0)} of` : "those who came to"} ${w.place()}`;

/** What raiders do with each thing they carry off, by its place in `GOODS`. */
const LOOT: Readonly<Record<number, string>> = {
  [GOOD.grain]: "carried off the harvest",
  [GOOD.livestock]: "drove off the herds",
  [GOOD.salt]: "carried off the salt",
  [GOOD.ore]: "carried off the ore",
  [GOOD.furs]: "carried off the furs",
  [GOOD.honey]: "carried off the honey",
  [GOOD.wine]: "emptied the wine cellars",
  [GOOD.oil]: "carried off the oil",
  [GOOD.horses]: "drove off the horses",
  [GOOD.dyes]: "carried off the dyes",
  [GOOD.spices]: "carried off the spices",
  [GOOD.incense]: "carried off the incense",
  [GOOD.ivory]: "carried off the ivory",
  [GOOD.amber]: "carried off the amber",
  [GOOD.pearls]: "carried off the pearls",
  [GOOD.gems]: "carried off the gems",
  [GOOD.tea]: "carried off the tea",
  [GOOD.silver]: "carried off the silver",
  [GOOD.arms]: "emptied the armouries",
  [GOOD.cloth]: "carried off the cloth",
  [GOOD.glass]: "carried off the glass",
  [GOOD.silk]: "carried off the silk",
  [GOOD.sugar]: "carried off the sugar",
  [GOOD.paper]: "carried off the paper",
  [GOOD.porcelain]: "carried off the porcelain",
};

/** What raiders did: "burned A and B and drove off the herds". */
function raidDone(w: Writer): Piece[] {
  const loot = w.e.effects.find((f) => f.kind === "loot");
  const { good, lost } = loot?.kind === "loot" ? loot : { good: -1, lost: 0 };
  const took =
    LOOT[good] ?? (lost < 20 ? "led captives away" : `led about ${roughly(lost)} people away`);
  if (w.e.settlements.length === 0) return [took];
  const done = damageOf(w).share >= 0.4 ? "burned" : "plundered";
  return say`${done} ${w.struckPlaces(false)}${w.e.settlements.length > 1 ? "," : ""} and ${took}`;
}

/** How a siege went and how long it lasted: "five months", "a year". */
function siegeOf(w: Writer): { held: boolean; time: string } {
  for (const f of w.e.effects) {
    if (f.kind !== "siege") continue;
    const time = f.months === 1 ? "a month" : f.months === 12 ? "a year" : null;
    return { held: f.held, time: time ?? counted(f.months, "month", "months") };
  }
  return { held: false, time: "some months" };
}

/** What flooded the places of a flood: its river, or the sea. */
function waterOf(w: Writer): Piece[] {
  const cause = w.e.causes[0];
  return cause?.kind === "condition" && cause.code === "high-water"
    ? w.river(cause.value)
    : ["the sea"];
}

/** The ways to say why a place gained a quarter. */
function quarterWays(w: Writer, kind: QuarterKind, of: number): Piece[][] {
  const at = say`${w.settlement(0)} in ${w.place()}`;
  const other = w.settlement(1);
  const craft = CRAFTSMEN[of] ?? "craftsmen";
  switch (kind) {
    case "court":
      return [
        say`The court of ${w.realm(0)} gave ${at} a quarter of its own`,
        say`In ${at}, a quarter grew up around the court of ${w.realm(0)}`,
        say`${at} grew a new quarter for the court of ${w.realm(0)}`,
      ];
    case "harbour":
      return [
        say`${at} built a harbour quarter for its trade with ${other}`,
        say`A harbour quarter grew up at ${at}, where the ships for ${other} lay`,
        say`The ships that sailed to ${other} gave ${at} a harbour quarter`,
      ];
    case "crossing":
      return [
        say`${at} spread across its river, on the way to ${other}`,
        say`A quarter grew up on the far bank at ${at}, on the way to ${other}`,
        say`On the way to ${other}, ${at} built a quarter across the river`,
      ];
    case "craft":
      return [
        say`The ${craft} of ${at} moved into a quarter of their own`,
        say`${at} had so many ${craft} by now that they filled a quarter of their own`,
        say`A quarter of ${craft} grew up in ${at}`,
      ];
    case "newcomers":
      return of < 0
        ? [
            say`Settlers of ${w.people(0)} built a quarter of their own in ${at}`,
            say`In ${at}, settlers of ${w.people(0)} came to live in a quarter of their own`,
            say`${at} gained a quarter of ${w.people(0)}, who had taken the land`,
          ]
        : [
            say`People from ${other} settled in ${at} and built a quarter of their own`,
            say`${at} took in people from ${other}, who built a quarter there`,
            say`A quarter grew up in ${at} for people who had left ${other}`,
          ];
  }
}

/** The ways to say what a place walled itself in with. */
function wallWays(w: Writer, wall: WallKind, ring: number, replaces: boolean): Piece[][] {
  const at = say`${w.settlement(0)} in ${w.place()}`;
  if (replaces)
    return [
      say`${at} replaced its palisade with a wall of stone`,
      say`A wall of stone took the place of the palisade around ${at}`,
      say`${at} pulled down its palisade and built a wall of stone`,
    ];
  if (wall === "bastion")
    return [
      say`${at} ringed itself with bastions against cannon`,
      say`Bastions were built all around ${at}`,
      say`${at} gave itself bastions, as strong as walls could be`,
    ];
  const what = wall === "stone" ? "a wall of stone" : "a palisade";
  if (ring === 1)
    return [
      say`${at} built ${what} around itself`,
      say`${what} was built around ${at}`,
      say`${at} closed itself in with ${what}`,
    ];
  return [
    say`${at} had outgrown its walls and built ${what} further out`,
    say`${what} was built around the outer quarters of ${at}`,
    say`${at} built its ${nth(ring)} ring of walls, wider than the last`,
  ];
}

/** Below this share of the known world, a toll is told as a count of people. */
const SHARE_FLOOR = 0.045;

/**
 * What an epidemic killed: the nearest share of the known world's people when it took at least
 * `SHARE_FLOOR` of them ("about a third of the people of the known world"), else a rounded count
 * and the realms it reached ("about 3,000 people in 2 realms").
 */
function tollOf(w: Writer): string {
  const e = w.world.society.history.epidemics[w.e.subjects[0]?.id ?? -1];
  if (e === undefined) return "many people";
  const share = e.population > 0 ? e.deaths / e.population : 0;
  if (share >= SHARE_FLOOR) {
    return `about ${shareSaid(share)} of the people of the known world`;
  }
  const where = e.realms.length > 0 ? ` in ${counted(e.realms.length, "realm", "realms")}` : "";
  return `about ${roughly(e.deaths)} people${where}`;
}

/** The outcome of the war of a peace event, as the war's record gives it. */
function outcomeOf(w: Writer): string {
  const war = w.world.society.history.wars[w.e.wars[0] ?? -1];
  return (war === undefined ? undefined : OUTCOME[war.outcome]) ?? "an agreed peace";
}
