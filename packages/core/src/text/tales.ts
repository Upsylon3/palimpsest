import type { TRADES } from "../plan/legends";

/**
 * The lines legends are put together from.
 *
 * A line holds slots in braces. A slot is something of the place and the year (`Tale.slot` in
 * `legends.ts`: a gate that stood, a neighbour, the water), another table of this file, or a choice,
 * `{a|b}`. `{?x}` says that the line needs x and adds nothing. A line with a slot that cannot be
 * filled is passed over.
 */
export interface Line {
  say: string;
  /** What the story is remembered by; "" ends the tale with the line, "*" is what a slot drew. */
  thing: string;
  /** What is still done with it, in the third person. */
  rite: string;
}

const l = (say: string, thing = "", rite = ""): Line => ({ say, thing, rite });

/** How a story begins, by what happened (and what the story turns on); `any` is for the other events. */
export const OPENINGS: Record<string, readonly Line[]> = {
  siege: [
    l("{foe} lay before the walls for {span}"),
    l("For {span} nothing came in by {way}, and nobody went out by it"),
    l(
      "{foe} camped on the road to {neighbour} for so long that children were born there who took {town} for a hill",
    ),
    l("{foe} had sworn to sleep under no roof but one in {town}, and slept in the rain for {span}"),
    l(
      "{foe} had brought ladders that were a hand too short, and sat down for {span} to wait for longer ones",
    ),
    l("{foe} had only asked for water for the horses, as they tell it, and stayed for {span}"),
    l("After {span} they were boiling saddles in {town}, and {foe} could smell it"),
    l(
      "{foe} planted beans outside the walls, as one does who means to stay, and ate them for {span}",
    ),
  ],
  sack: [
    l(
      "{foe} came {on a market day|in the middle of a wedding|at milking time}, by {way}, and was taken for {pilgrims|horse dealers|guests}",
    ),
    l("{foe} had been promised {town} for {few} days, as others are promised pay"),
    l("The smoke was seen from {neighbour}, where they thought that somebody was burning stubble"),
    l("There had been {few} warnings, and each messenger had been thanked and given soup"),
    l("{foe} had been paid to go round {town}, and came back to say that one coin was false"),
    l(
      "{foe} asked by {way} whether this was {town}, and was told yes before anybody had thought about it",
    ),
    l(
      "{foe} was gone again before {the milk had boiled|the bread was out of the oven|anyone had found the bell rope}",
    ),
  ],
  fire: [
    l("The fire was small at first, and people came to warm their hands at it"),
    l("The fire began in the only house in {town} that had never had one"),
    l("The kitchen of {who} was the first to burn. {his} supper is said to have been very good"),
    l("The fire began with somebody who wanted to be rid of a wasps' nest"),
    l("The fire came down the street in no hurry, and looked in at every window"),
    l("The fire began with a candle that {who} had left burning for a guest who did not come"),
    l(
      "On the night of the fire the wind blew from the {north|east|south|west}, which it had never done before",
    ),
    l(
      "Nobody rang the bell, because {who} had dreamed of a fire the night before and been laughed at",
    ),
    l(
      "The fire began under the bed of {who}. {he} had been looking for a {coin|shoe|ring} with a candle",
    ),
    l("{?timber}The houses had all been cut from one wood, and burned together as they had grown"),
    l(
      "{?dry}Before the fire it had not rained for {a hundred|ninety|eighty} days, and people had stopped mentioning it",
    ),
    l(
      "{?crowded}The houses stood so close together that one lamp did for two of them, and one fire for all",
    ),
    l("The fire began in {few} houses at once: so many families say that it began with them"),
    l("There had been {few} small fires in {town} that year, and nobody got up for the large one"),
    l("The bell was rung for the fire, and half of {town} took it for the evening prayer"),
    l(
      "The fire was seen first in {neighbour}, and they sent a boy over to ask whether it was meant",
    ),
    l("Nobody agrees on where the fire began, only that it was next door"),
    l("The first house that the fire took was the one where the buckets were kept"),
    l("It was the evening of a wedding, and people took the fire for a part of it"),
    l(
      "The fire crossed the street {twice|three times|four times}, as if it had forgotten something",
    ),
    l("{who} had smelled the fire since noon, and had been told that it was the soup"),
    l("{?cold}There was water in every bucket when the fire came, and a hand of ice on the water"),
    l(
      "On the day of the fire there had been a smell of {singed wool|burnt milk} since the morning, and everybody blamed somebody",
    ),
    l("The fire was reported three times, and twice it was the baker"),
    l("On the evening of the fire {who} had said that it was too quiet"),
    l("The fire jumped the well, which nobody had thought of"),
    l("There was a play that evening with a fire in it, and when the real one came people clapped"),
  ],
  flood: [
    l("{water} came in by the back doors while everybody was watching the front"),
    l("It is not true that nobody had been told. {water} had been saying it for {few} days"),
    l("{who} had put a stick in the bank to see whether {water} was rising. The stick went first"),
    l("{water} came up in the night, without rain"),
    l("{?river}For {few} days {water} ran backwards, and the fish with it"),
    l("The water knew the way. It turned at {spot} and stopped at every door"),
    l("{water} asked three times, as water does, and the third time it did not wait"),
    l("{?sea}The sea went out farther than anyone had seen it go, and people went down to look"),
    l("When {water} went down again there were eels in the ovens"),
    l("{water} had been quiet all year, and nobody had thought to ask why"),
    l("{water} was heard before it was seen, like somebody moving a bed in the next room"),
    l("A table came down the street first, laid for supper, and {water} came after it"),
    l("When {water} rose, the ducks were on the roofs before anyone else had thought of it"),
    l(
      "There was a mark for how high {water} could rise. That year it was read by somebody in a boat",
    ),
    l(
      "After {few} days of rain {water} came up as far as the first step, and rested there, and came on",
    ),
    l("The frogs stopped on the evening before {water} rose, and nobody missed them until later"),
    l("{?river}{water} had been so low that summer that somebody had planted beans in it"),
    l(
      "The mice moved upstairs on the first day and the people on the second, and on the third {water} came",
    ),
    l("{water} set a {boat|haystack|henhouse} down in front of {temple} and went back for more"),
    l("On the evening before the flood {water} could be heard from every bed in {town}"),
    l("Somebody had left {way} open, and {water} came in"),
  ],
  earthquake: [
    l("The bells rang first, by themselves"),
    l(
      "The earthquake lasted as long as it takes to say a name, and people still differ about the name",
    ),
    l("The cattle lay down first, and then the walls"),
    l(
      "The dust stood over {town} for {few} days, and in it people called each other by the wrong names",
    ),
  ],
  raid: [
    l("{foe} had been there in spring to sell {combs|horses|rope}, and knew the way"),
    l(
      "{foe} came {at milking time|between two harvests|on the day of a funeral}, and were gone by supper",
    ),
    l("That year {foe} came twice. The first time they had only counted"),
    l("{foe} had come for {loot}, and took {the doors|the ladders|every left shoe} as well"),
    l("{foe} asked for the road to {neighbour}. They were shown it, and stayed"),
    l("{foe} had run out of {salt|bread|patience} on the way, and {town} was nearer than home"),
    l("{foe} had been looking for {neighbour}, and nobody had the heart to tell them"),
    l("{foe} brought their own sacks, with {few} different names on them"),
    l("{foe} wiped their feet at the first house, and that was the last of it"),
    l("{foe} were early that year. In {town} the {soup|washing|hay} was not even dry"),
    l("Everybody in {town} had heard of {foe}, and thought that they would be taller"),
    l("{foe} took {loot}, and forgot a man, who was given a bed and a wife"),
  ],
  eruption: [
    l("The ash came down like snow, and the children ran out with their tongues out"),
    l("It was dark at noon, and in {town} they lit the lamps and went on eating"),
    l("{mountain} had always been somebody else's mountain"),
    l("{mountain} had been asleep for so long that goats were named after it"),
    l("For {few} days the sun had come up green, and somebody in {town} had sold hats against it"),
    l(
      "{mountain} had smoked for {few} days, and people had hung their hams on the roof to make use of it",
    ),
    l(
      "The ash lay so deep that for {few} weeks people went in and out by the {chimney|upper window}",
    ),
    l("{mountain} cleared its throat in the night, and every dish in {town} answered"),
    l("The first stone came through the roof of {who}, who paid for the hole and kept the stone"),
  ],
  conquest: [
    l(
      "{?after-peace}It was decided at a table a long way off, by people who said the name of {town} wrong",
    ),
    l("{?after-peace}A new flag came by {way} in a box, with instructions"),
    l("{foe} sent {few} riders ahead to say that it was coming, and the riders stayed for supper"),
    l("{foe} came by {way} at harvest time, and was handed rakes"),
    l(
      "{foe} marched through {town} on the way to somewhere else, and heard only in {neighbour} that it had taken it",
    ),
    l("{foe} came up the road with drums, and a clerk walking in front"),
    l("The new lord's men asked for {town} by name, and were told that they had passed it"),
    l("{foe} sent a herald to ask whether {town} would open or be opened"),
    l(
      "{foe} had {town} on the map in the wrong place, and marched for {few} days to where it was not",
    ),
    l("{foe} arrived in the middle of {a wedding|the harvest|a funeral}, and was asked to wait"),
    l("The battle had been somewhere else. The news of it came by {way}, on foot"),
    l("The new lords sent a cook ahead, and came a week later"),
    l("The flags were changed at night, so as not to upset anybody"),
    l("The news that {town} had changed hands was brought by the man who came for the taxes"),
    l("A herald read it out by {spot}, and the wind was against him"),
  ],
  founding: [
    l("{?by-land}They had been walking since {the thaw|the harvest|the first snow}"),
    l("This was the third place that the first families had tried"),
    l("They had a map, and there was nothing on it here. That was what they were looking for"),
    l("{?by-land}They had set out with {few} carts and a quarrel, and they still had the quarrel"),
    l("Nobody had told them how far it was"),
    l("They were on speaking terms again by then"),
    l("{?river}They had followed {water}, because it seemed to know where it was going"),
    l("{?sea}They came by boat, and were not good at it"),
    l("{?by-land}{?cold}The snow had let them through a day early, and they made the most of it"),
    l("They had meant to go farther"),
    l(
      "{?by-land}They had asked everybody they met on the road, and everybody had pointed another way",
    ),
    l("It is agreed that it was raining"),
    l("They had brought everything with them except a plan"),
    l("In {neighbour} they will tell you that the best of them stayed at home"),
    l("They had left in a hurry, and for a long time nobody would say why"),
    l("They came by night, and saw in the morning what they had chosen"),
    l("They had come to look at another place, and it was taken"),
    l("They came with the {swallows|cranes|geese}, and did not leave with them"),
    l("The old ones wanted to stop, and the young ones wanted to have been asked"),
    l("They had drawn lots for the land, and this was the last one in the hat"),
    l("This land had been promised to somebody else, who never came to look at it"),
    l("They had one good saw between them, and a list of whose turn it was"),
    l("They had buried nobody on the way, and took that for a sign"),
    l("There was one more of them than had set out, and they stopped here to count again"),
    l("On the oldest map there is a {lion|fish|tree} drawn here, and nothing else"),
    l(
      "Somebody had been here before them and left a {gate|ladder|bench}, and nothing that went with it",
    ),
    l("{?by-land}They had followed a fence, and it ended here"),
    l("They had been told exactly where to go, by somebody who had never been there"),
    l("{?by-land}The children had begun to ask whether they lived in the cart"),
    l("They had eaten the last of the {cheese|beans|apples}, and nobody would say who"),
    l("It was the first evening on which nobody asked how far it was"),
    l("{?by-land}There were two roads, and a {cow|dog|goose} on the other one"),
    l("They had passed the place twice already"),
    l("The one who knew the way had stopped speaking to the others"),
    l("They had a {bell|door|millstone} with them, and were tired of carrying it"),
    l("{?by-land}They had been going downhill for {few} days, and here it stopped"),
    l("It had been a wet summer, and this was the first place where the blankets dried"),
  ],
  "founding:single": [
    l("It was not meant to be a town"),
    l("Nobody else had wanted the place"),
    l("There was nothing here then but a signpost to {neighbour}"),
    l("There was a good deal of sky here then, and nothing under it"),
    l("The land was said to be no good, and that kept it cheap"),
    l("On the oldest map there is one chimney here"),
    l(
      "They say in {neighbour} that the place was haunted. Somebody who wanted it had told them so",
    ),
    l("It is a large town for how it began"),
    l("The road went round the place then, by some distance"),
    l("Nobody had lived here before, and nobody had asked to"),
    l("At first the place was only a light that could be seen from the road"),
    l("There are three houses in {town} that are the oldest, and this is told about each of them"),
    l("The first tax collector counted one hearth here, and asked where the rest were"),
    l("For a long time they thought in {neighbour} that somebody was lost here, and sent soup"),
    l("There was a light here one evening, and the next evening there were two"),
    l("People say that it was only meant for the summer"),
    l("Somebody had to live here, they say, because there was already a gate"),
    l("The first winter here is not talked about"),
  ],
  sickness: [
    l("The sickness had been in {neighbour} for a week already"),
    l("The bells had stopped in {neighbour}, and people here waited for the sickness"),
    l("The sickness was expected on a feast day, and people had dressed for it"),
    l("Nobody in {town} had been ill for a year, and the sickness must have heard them say so"),
    l("People said that the sickness was only in {neighbour}, as people do"),
    l("The sickness came by the road, like everybody else"),
    l("They speak of the sickness here as one would of an uncle"),
    l("The physician had left the evening before the sickness came"),
    l("The sickness had asked for {town} by name, they say"),
    l("They had hung {onions|wet sheets|keys} in the doorways against the sickness"),
    l("The sickness came on a market day, when it was easy to miss"),
    l("There had been a dream about the sickness, and it had been wrong about the hat"),
    l(
      "The sickness was expected in spring and came in the autumn, when the vinegar had been put away",
    ),
    l("When the sickness came, the first to lie down was the one who sold the cures"),
    l("Everybody in {town} remembers the sickness as something that happened to the neighbours"),
    l("They had lit fires at the corners against the sickness, and it came and stood by them"),
    l("The dogs knew of the sickness first, and were quiet for {few} days"),
    l(
      "In the year of the sickness the bread was left on the step, and the money in a bowl of vinegar",
    ),
    l(
      "{?walls}The gates had been shut against the sickness, and one of them opened again for the flour",
    ),
    l("The sickness had been to {neighbour} the year before, and had asked the way"),
    l("Nobody saw the sickness come in, and {few} people say that they held the door for it"),
    l("The sickness came with the {wool|salt|herring}, and was unpacked with it"),
    l("That was the winter of the sickness, when people greeted each other with a stick"),
    l(
      "They had burned {juniper|rosemary|old shoes} against the sickness, and it coughed, and came in",
    ),
    l("The sickness was late, and by then some people had grown tired of waiting for it"),
    l("The sickness was shown a line of chalk by {way}, and stepped over it"),
  ],
  faith: [
    l("{faith} had been in {neighbour} for years, and nobody had thought it catching"),
    l("Nobody in {town} will say who was the first"),
    l("They had been satisfied with the old prayers, on the whole"),
    l("The keepers of the old prayers had all gone to a funeral in {neighbour}"),
    l("There had been talk of {faith} at the market, between the onions and the geese"),
    l("The old prayers had been said for rain that year, and it had not helped"),
    l("There are two ways to tell it, one for each side of the temple"),
    l("People had come to hear of {faith} only because it was warm inside"),
    l("The new prayers were shorter, and that was held against them"),
    l("The old prayers had grown so long that nobody knew how they ended"),
    l("Until then {faith} had only been heard of in {town} in jokes"),
    l("The first prayers of {faith} were said in a stable, because of the rain"),
    l("There were {few} people at the first of the new prayers, and they shared one lamp"),
    l("The old prayers had to be paid for, and these were free"),
    l(
      "A letter about {faith} had been going round {town} for a year, and nobody asked who had written it",
    ),
    l(
      "The elders met about {faith} {few} times, and each time somebody had to go and see to the cows",
    ),
  ],
  any: [
    l("{?since-fire}People were still counting spoons after the fire"),
    l(
      "{?since-fire}Half of the roofs were new that year, because of the fire, and the other half were nervous",
    ),
    l("{?since-flood}People still kept their shoes on the table, because of the flood"),
    l("{?since-flood}There was still mud in the beds that year"),
    l("{?since-siege}There were still army tents on the washing lines"),
    l("{?since-siege}People had only just stopped saving crusts"),
    l("{?since-sack}There was not one lock left in {town} that year, and little to lock away"),
    l("{?since-sack}There were more chimneys than houses that year"),
    l("{?since-earthquake}Everybody still slept with the door open, because of the earthquake"),
    l("{?since-earthquake}The bell still rang by itself now and then, after the earthquake"),
    l("{?since-raid}The cows were still counted twice a night, because of the raid"),
    l(
      "{?since-raid}Nobody in {town} could hear a horse that year without going down to the cellar",
    ),
    l("{?since-eruption}They were still sweeping the ash from one side of the street to the other"),
    l("{?since-eruption}Everything was still grey that year, and people wore red to be found"),
    l("{?since-sickness}There were more beds than people that year"),
    l("{?since-sickness}The bells had only just been given a rest"),
    l("{?since-market}The market was new, and nobody knew yet what to ask for a goose"),
    l("{?since-conquest}That was the year in which the coins had the wrong face on them"),
    l("{?since-conquest}There were new lords that year, and they had brought their own salt"),
    l("{?since-founding}{town} was so young then that nobody had died there yet"),
    l("{?since-founding}There were only {few} chimneys then, and people knew them by their smoke"),
    l("It was a good year for plums, and nobody was expecting anything"),
    l("That was the summer in which the storks left early"),
    l("There are two ways to tell it, and this is the shorter"),
    l("Everybody who saw it is dead, so there is no doubt about it"),
    l("Nobody who was there ever spoke of it, which is how it is known"),
    l("It was a day like any other, as they always say"),
    l("The older people tell it with more horses"),
    l("In {neighbour} they tell it the other way round"),
    l("It is not written down anywhere, and people point that out"),
    l("It was in the winter that everybody's grandmother remembers"),
    l("The one who tells it best lives by {spot}, and has to be asked twice"),
    l("It is usually told to strangers first"),
    l("It is told on the way home, never on the way out"),
    l("Whoever tells it begins by shutting the window"),
    l("They tell the same story in {neighbour}, about {neighbour}"),
    l("The children know it better than the old people, and correct them"),
    l("It has to be told in one breath, because somebody always interrupts"),
    l("There was once a page about it in the temple, and somebody needed the paper"),
    l("It happened on a washing day, so everybody had seen it"),
    l("That was the year with two harvests, if you believe the rest"),
    l("Nobody who was there ever told it, and that is how people know that it is true"),
    l("If you believe {neighbour}, none of this happened"),
    l("It used to be longer"),
    l("It is told with the hands, and loses something on paper"),
    l("There was a witness, and that is the trouble with it"),
  ],
};

/**
 * What a story turns on, by what was changed and, after a colon, what happened. A tale takes the
 * more special table first.
 */
export const TURNS: Record<string, readonly Line[]> = {
  betrayal: [
    l(
      "{who}, {motive}, left {gate} unbarred",
      "bolt",
      "draws the bolt of {gate}, counts to a hundred and pushes it home again",
    ),
    l(
      "{who}, {motive}, let down a rope behind {spot}",
      "rope",
      "lets down a rope behind {there} and draws it up again",
    ),
    l(
      "{?walls}{?wine}{who}, {motive}, showed them where {stream} goes in under the wall",
      "grating",
      "pours a cup of wine into {stream}",
    ),
    l(
      "{who}, {motive}, put a lamp in the one window that nobody watched",
      "lamp",
      "puts a lamp in a window and stands in front of it",
    ),
    l(
      "{who}, {motive}, oiled the hinges of {gate} and went to bed early",
      "hinge",
      "oils the hinges of {gate}",
    ),
    l(
      "{who}, {motive}, cooked for the watch that night, and the watch slept",
      "supper",
      "takes a supper to the watch and stays until it is eaten",
    ),
    l(
      "{who}, {motive}, rang for a fire at the far end of the town, and everybody ran there",
      "bell",
      "rings the bell once and tells people to stay where they are",
    ),
    l(
      "{who}, {motive}, lent them {few} coats off the washing line. They came in with the woodcutters and were wished a good evening",
      "coat",
      "hangs a coat by {spot} that belongs to nobody",
    ),
    l(
      "{who}, {motive}, told them the word that opened {gate} after dark",
      "word",
      "has to say a word at {gate} before being let in",
    ),
    l(
      "{who}, {motive}, went out with the geese that evening and left the small door on the latch",
      "goose",
      "drives a goose out by {way} and home by another road",
    ),
  ],
  "betrayal:raid": [
    l("{who}, {motive}, had put the dogs in that night", "dog", "lets every dog out at dusk"),
    l(
      "{who}, {motive}, had said aloud in {neighbour} how many cows there were in {town}",
      "count",
      "counts the cows aloud and gets the number wrong",
    ),
    l(
      "{who}, {motive}, had left a lamp burning by {spot}, where nobody had ever needed one",
      "lamp",
      "lights a lamp by {there} and blows it out at once",
    ),
    l(
      "{who}, {motive}, had chalked a cross on every door that was worth the trouble",
      "chalk",
      "chalks a cross on every door in the street, so that none stands out",
    ),
    l(
      "{who}, {motive}, had told them which houses had a cellar",
      "cellar",
      "leaves the cellar door open for a night",
    ),
  ],
  "trick:raid": [
    l(
      "{who} hung bells on {few} goats and drove them round {town} in the dark. It was taken for an army with a great many cooks",
      "goat bell",
      "drives a goat with a bell round {town} after dark",
    ),
    l(
      "{who} chalked the mark of the sickness on every door by {spot}, and there they turned round",
      "chalk mark",
      "chalks a door by {there} and washes it before noon",
    ),
    l(
      "{who} rolled out all the beer in {town} and went to hide. Most of them were still there in the morning, and were given back for {loot}",
      "barrel",
      "leaves a barrel by {spot} overnight",
    ),
    l(
      "{who} sold them {his} own cows by {way}, and had them home again before light. It was done {few} times",
      "cow",
      "sells a cow for a penny and leads it home by another road",
    ),
    l(
      "{who} sat by {spot} with a ledger and asked each of them for a name. They had never been written down before, and went away",
      "ledger",
      "writes down the name of every stranger",
    ),
    l(
      "{who} walked home the way they had come, and moved every signpost",
      "signpost",
      "turns a signpost round for a day",
    ),
  ],
  "warned:raid": [
    l(
      "The geese by {spot} had made such a noise that {who} got up and threw a shoe at them",
      "shoe",
      "throws a shoe at a goose",
    ),
    l(
      "A pedlar had asked how many dogs there were in {town}, and what they were called. {heed}",
      "dog",
      "calls every dog in the street by its name",
    ),
    l(
      "For {few} evenings a child had said that there were lamps where nobody lived. {heed}",
      "lamp",
      "looks out after dark until a lamp is lit",
    ),
    l(
      "{who} had buried {his} spoons that week, and said that it was good for them",
      "spoon",
      "buries a spoon and digs it up again",
    ),
  ],
  trick: [
    l(
      "{who} baked the last flour in the town into {few} loaves and threw them from the wall. {outcome}",
      "loaf",
      "throws a loaf over the wall",
    ),
    l(
      "{who} lit a fire in every empty house, and the camp counted more smoke than it had men. {outcome}",
      "smoke",
      "lights a fire in an empty house and lets it burn until morning",
    ),
    l(
      "{who} drove the same {six|seven|nine|eleven} cows past {way} until dark, and from the camp they made a herd. {outcome}",
      "cow",
      "walks a cow {few} times round {spot}",
    ),
    l(
      "{who} set the hats of the dead along the wall, and moved them a little every hour. {outcome}",
      "hat",
      "hangs a hat on the wall by {way}",
    ),
    l(
      "{who} sold them water from {water} by the cup, and by spring they had paid more for it than {town} was worth. {outcome}",
      "cup",
      "pours a cup of water on the road by {way}",
    ),
    l(
      "{who} had the bells rung as for a wedding, {few} nights running. {outcome}",
      "bell",
      "rings the bell at midnight as for a wedding",
    ),
    l(
      "{who} had {gate} opened and the road in front of it swept. {outcome}",
      "broom",
      "sweeps the road in front of {gate}",
    ),
    l(
      "{who} wrote to their captain every day, kindly, in a hand very like his mother's. {outcome}",
      "letter",
      "leaves a letter by {way} that is addressed to nobody",
    ),
    l(
      "{who} asked for one day's peace to bury a cousin, and brought the coffin home full of corn. {outcome}",
      "coffin",
      "carries an empty box out by {way} and a full one home",
    ),
    l(
      "{who} went out by {way} with a lamp, sat down among the tents and asked what they would do with {town} once they had it. Nobody knew. {outcome}",
      "lamp",
      "goes out by {way} with a lamp and asks the first stranger what he wants here",
    ),
    l(
      "{who} challenged their best man to a game of draughts, and thought about the first move for {few} weeks. {outcome}",
      "move",
      "sets out a board by {spot} and makes one move",
    ),
  ],
  "wonder:siege": [
    l(
      "On the last night a fog came up from {water} and stood about the tents. When it went, so had they",
      "fog",
      "opens every window by {spot} when there is a fog",
    ),
    l(
      "Every stone they threw was found in the morning at the foot of the wall, laid in a row by size",
      "row",
      "lays {few} stones in a row by {spot}, the smallest first",
    ),
    l(
      "On the last night all their tents fell down at once, though there was no wind, and they took it for advice",
      "tent",
      "puts up a tent by {way} and lets it fall",
    ),
    l(
      "On the last night every horse in the camp turned round and faced the other way. Nobody argued with them",
      "horse",
      "turns a horse round by {way}",
    ),
    l(
      "On the last night the moon rose twice, the second time from behind {town}",
      "second moon",
      "goes to {spot} and looks for the second moon",
    ),
    l(
      "A child on the wall by {way} counted the camp aloud every evening, and every evening there was one fewer. They began to look at each other",
      "count",
      "counts the houses aloud from the wall and leaves one out",
    ),
    l(
      "{?cold}On the last night it snowed on the camp and not on {town}. In the morning there were footprints, and they led away",
      "snow",
      "sweeps the road by {way}, whether there is snow or not",
    ),
    l(
      "One morning nobody in the camp could remember the word for {ladder|wall|forward}, and without it no order could be given",
      "word",
      "asks for the word by {spot} and is not told",
    ),
  ],
  denied: [
    l(
      "They were told that the lord was out, and that they might wait. {who} brought them chairs",
      "chair",
      "sets out a chair by {spot} and lets nobody sit on it",
    ),
    l(
      "There was a vote on it, which {town} won",
      "vote",
      "asks for a show of hands by {spot} and counts them wrong",
    ),
    l(
      "{who} asked to have it in writing, and is said to be still reading",
      "page",
      "reads by {spot} with one finger on the first line",
    ),
    l(
      "Nobody told {who}, out with the sheep that day. {he} went on being nobody's subject until {he} died, and it suited {him}",
      "good news",
      "is told nothing all day",
    ),
    l(
      "The new flag was taken down every night by the wind, which in {town} comes with a ladder",
      "ladder",
      "leaves a ladder by {spot} and looks the other way",
    ),

    l(
      "The keys were never handed over. {who} dropped them down a well, and the well was filled with stones",
      "key",
      "drops a key into a well and fishes it out again",
    ),
    l(
      "Nobody in {town} will tell you that it was taken. The gates stood open that morning, they say, as they do every morning",
      "gate",
      "opens {gate} before sunrise and says that it was open",
    ),
    l(
      "They were let in as guests. They have been treated as guests ever since, and asked every spring how long they mean to stay",
      "guest",
      "asks the lord's man how long he means to stay",
    ),
    l(
      "{who} counted them in, one by one, and gave them a receipt",
      "receipt",
      "reads the receipt aloud by {spot}",
    ),
    l(
      "It was {neighbour} that fell, they say. {who} had turned the signpost round",
      "signpost",
      "turns the signpost on the {neighbour} road the wrong way for a night",
    ),
    l(
      "What the army marched into was a cow pasture. {who} had told them that it was {town}, and they were too tired to argue",
      "pasture",
      "raises a flag in a cow pasture",
    ),
    l(
      "It was never lost, only lent, and {who} wrote down the day it was to be given back. The paper has been mislaid",
      "paper",
      "looks for the paper by {spot}",
    ),
  ],
  "denied:sickness": [
    l(
      "The bells were rung for {few} days as if everybody had died already, and it turned round by {way}",
      "bell",
      "rings the bell for somebody who is well",
    ),
    l(
      "{who} wrote another name over the gate, and it had never been good at reading",
      "wrong name",
      "covers the name of the town with a cloth",
    ),
    l(
      "{who} told it that it had been here already. It looked ashamed, and left",
      "second visit",
      "tells a visitor that he has been here before",
    ),

    l(
      "A traveller in grey asked {who} for the way to {town}. {he} said that it had burned down long ago, and pointed along the road to {neighbour}",
      "wrong road",
      "stands by {way} and sends one stranger the wrong way",
    ),
    l(
      "Every door in {town} was painted shut for {twelve|fourteen|twenty} days. It knocked, and found nobody at home",
      "painted door",
      "knocks at a wall by {spot} and waits",
    ),
    l(
      "Everybody changed names with the house next door that week, and it could not find anyone on its list",
      "list",
      "answers all day to the name of the house next door",
    ),
    l(
      "{who} met it by {way} and said that the town was full",
      "full house",
      "sits by {way} until dark and tells everyone that the town is full",
    ),
    l(
      "It is said to have gone past on the road to {neighbour}, and to have raised its hat",
      "hat",
      "raises a hat to the {neighbour} road when there is nobody on it",
    ),
    l(
      "{who} had let the grass grow over the road by {way}, and it thought that nobody lived here any more",
      "grass",
      "leaves the grass by {way} uncut",
    ),
    l(
      "The children had been told to answer for their parents, and it could not get a word in",
      "chatter",
      "talks without a stop from one corner to the next",
    ),
    l(
      "{who} paid its toll by {way} so that it would go round, and wrote it down under repairs",
      "toll",
      "pays a toll for somebody who goes round the town",
    ),
    l(
      "It came at dinner time, and was asked to come back later. Nobody has seen it come back",
      "dinner",
      "asks a guest to come back after dinner",
    ),
    l(
      "They had hung the washing across every street that week, and it did not like to push through",
      "washing line",
      "hangs out washing across the {neighbour} road",
    ),
    l(
      "{who} sat by {way} with a ledger and asked it for its papers. It is still looking for them",
      "ledger",
      "asks every stranger for papers, and cannot read them",
    ),
    l(
      "Somebody had shut the road with a rope and a bell. It rang, and waited, and nobody came",
      "rope",
      "holds a rope across the road by {way} until somebody rings",
    ),
  ],
  guest: [
    l(
      "It had promised {who} to spare {his} family. {he} went from door to door all night, and by morning was related to everybody",
      "cousin",
      "calls everybody cousin until noon",
    ),
    l(
      "{?wine}It was given the best chair and the worst wine. {who} apologised for both, and it left early",
      "bad wine",
      "pours bad wine for a guest and apologises",
    ),
    l(
      "It took a room by {spot} and paid for a week. {who} gave it the money back",
      "week's rent",
      "pays for a room by {there} and does not sleep in it",
    ),
    l(
      "Everybody was polite to it. {who} asked when it was leaving, and it was so surprised that it said tomorrow",
      "tomorrow",
      "asks a guest when he is leaving",
    ),

    l(
      "It came in by {way} as an old man and asked for a bed. {who} gave him {his} own, and in that house nobody died",
      "bed",
      "makes up a bed that nobody sleeps in",
    ),
    l(
      "{who} met it by {spot} at dusk and played dice with it until the cocks crew. It lost, and left with only what it already had",
      "dice",
      "throws dice by {there} at dusk, against nobody",
    ),
    l(
      "It came barefoot by {way} and asked for shoes. {who} gave it a pair, and it thanked {him} and walked on to {neighbour}",
      "shoes",
      "leaves a pair of shoes by {way}",
    ),
    l(
      "It was let in because it knew everybody by name. {who} asked for its own, and it had to go home and look",
      "question",
      "asks the first stranger of the day for a name",
    ),
    l(
      "It sat down at a wedding by {spot} and ate nothing. {who} asked it to dance, and it left before the music was over",
      "dance",
      "dances one dance alone by {there}",
    ),
    l(
      "{who} said that the house next door was warmer. They said the same next door, and so it went down the street and out by {way}",
      "warmer house",
      "sends a guest to the house next door, where it is warmer",
    ),
    l(
      "It asked {who} to carry its bag. {he} carried it as far as the {neighbour} road, and put it down there",
      "bag",
      "carries an empty bag to the {neighbour} road and leaves it there",
    ),
    l(
      "{who} cut its hair for nothing, and took all day over it. By then it was late, and it had to go",
      "haircut",
      "has a haircut by {there} for nothing",
    ),
    l(
      "It wanted a room with a view. {who} showed it {few}, each worse than the last, and it said that it would think about it",
      "view",
      "shows a room that is not to let",
    ),
    l(
      "{who} lent it a coat with a hole in the pocket, and it lost its list before it came to {spot}",
      "coat",
      "lends a coat with a hole in the pocket",
    ),
    l(
      "It asked {who} for a glass of water, and got the story of {his} family instead. It left thirsty",
      "glass of water",
      "tells a guest the story of the family before there is anything to drink",
    ),
    l(
      "It slept in the hayloft for {few} nights and helped with the hay. When the work was done {who} paid it, and it went",
      "wages",
      "counts out wages for somebody who is not there",
    ),
    l(
      "{who} told it that {he} had been dead for years, and poured it a cup. It believed {him}, and excused itself",
      "empty chair",
      "drinks with an empty chair by {there}",
    ),
    l(
      "{who} was deaf and went to the door, and it had to shout. After that everybody knew that it was there",
      "knock",
      "knocks very loudly at a door by {there}",
    ),
    l(
      "It had come for the youngest son of the house, and {who} said that he had just gone out to look for it",
      "errand",
      "sends a guest after somebody who is not there",
    ),
    l(
      "{who} gave it a candle and a key to the house, and asked it not to wake anybody. It was very careful",
      "key",
      "walks through a house by {there} without waking anybody",
    ),
  ],
  "wonder:faith": [
    l(
      "A lamp burned in an empty house by {spot} for {few} nights, and nobody had filled it",
      "lamp",
      "lights a lamp by {there} and does not fill it",
    ),
    l(
      "{who}, who had not spoken since {he} was born, asked by {spot} when the prayers would begin",
      "first word",
      "says nothing until the prayers begin",
    ),
    l(
      "One evening every {goat|cow|dog} in {town} lay down facing the same way, and people went to see what was there",
      "herd",
      "leads a goat to {spot} and looks where it looks",
    ),
    l(
      "The new faith was first preached here after {few} months without rain, and it rained before the end. {who} said that {he} had asked for it",
      "wet sermon",
      "stands by {spot} with a hat held out for rain",
    ),
    l(
      "{who} had been carried to {spot} to hear the first sermon, and walked home. {he} said that it had been a long one",
      "stretcher",
      "is carried to {there} and walks home",
    ),
    l(
      "The birds by {spot} stopped at one hour every day, and people stopped to hear why",
      "quiet hour",
      "stops for an hour by {there}",
    ),
    l(
      "{who} had a well that had been dry for years. It filled on the evening of the first sermon, and {he} did not mention that it had been cleaned that week",
      "full well",
      "draws one bucket of water and pours it back",
    ),
    l(
      "{who} had not spoken to {his} brother for {few} years. They met by {spot} at the new prayers, and both said good evening",
      "good evening",
      "says good evening to somebody who does not answer",
    ),
    l(
      "One loaf was cut for the new prayers by {spot}, and it went round the whole town",
      "loaf",
      "cuts one loaf by {there} and sends it round",
    ),
  ],
  "wonder:flood": [
    l(
      "{who} set a lamp on the third step of the temple and would not move it. The water came up to the third step and stopped",
      "third step",
      "sets a lamp on the third step of the temple",
    ),
    l(
      "It went round the temple without a sound, as people do round somebody asleep",
      "sleeper",
      "walks round the temple barefoot",
    ),
    l(
      "{who} read to it from the door of the temple, and it had gone down before the end of the page",
      "page",
      "reads a page aloud from the door of the temple, to the water",
    ),
    l(
      "It left a fish on the threshold of the temple, as a cat would, and went",
      "fish",
      "lays a fish on the threshold of the temple",
    ),
    l(
      "It went round the temple and took {quarter} instead",
      "way round",
      "walks round the temple barefoot",
    ),
  ],
  "wonder:eruption": [
    l(
      "The ash fell everywhere but on the roof of {temple}, and in the morning there was a cat asleep on it",
      "cat",
      "carries a cat up to the roof of the temple",
    ),
    l(
      "The fire came down as far as {temple}, and went round it on both sides, as people go round someone who is asleep",
      "quiet",
      "walks round the temple once without a word",
    ),
    l(
      "{who} swept the step of {temple} all night, and as long as the broom went the ash stayed off it",
      "broom",
      "sweeps the step of the temple until sunrise",
    ),
    l(
      "A stone as large as a cow lay before the door of {temple} in the morning. It had rolled uphill for the last part, and stopped",
      "great stone",
      "sits on the great stone before the temple",
    ),
  ],
  "wonder:sack": [
    l(
      "They came as far as the temple. There one of them took off his helmet, and then all of them did, and nobody could say afterwards why",
      "helmet",
      "takes off a hat before the temple and goes home without it",
    ),
    l(
      "They asked for the temple, and were told that it was behind them. They turned round {few} times",
      "turning",
      "turns round {few} times before the door of the temple",
    ),
    l(
      "{who} sat down on the step of the temple and would not get up. What was behind {him} was still there in the morning",
      "seat",
      "sits on the step of the temple until morning",
    ),
  ],
  wonder: [
    l(
      "The fire came as far as the temple and lay down there like a dog",
      "dog",
      "puts out a bowl of water before the temple",
    ),
    l(
      "{who} sat down on the step of the temple and would not get up. What was behind {him} was still there in the morning",
      "seat",
      "sits on the step of the temple until morning",
    ),
    l(
      "The wind dropped when it came to the temple, as people drop their voices",
      "whisper",
      "whispers from the temple as far as {spot}",
    ),
    l(
      "Nobody saw who shut the door of the temple. It was warm to the touch for {few} days",
      "warm door",
      "lays a hand on the door of the temple",
    ),
    l(
      "They had given up the temple. In the morning it stood there with its lamp lit, and beside it a bucket that belonged to nobody",
      "bucket",
      "sets a full bucket down before the temple",
    ),
    l(
      "It knocked at the door of {temple}, and when nobody answered it left",
      "knock",
      "knocks at the door of the temple and goes away",
    ),
    l(
      "Somebody was heard sweeping in {temple} all night. In the morning it was empty, and very clean",
      "broom",
      "sweeps the steps of the temple before sunrise",
    ),
    l(
      "It read what is written over the door of {temple}, a line at a time, and went back the way it had come",
      "inscription",
      "reads what is written over the door of the temple, and walks away backwards",
    ),
    l(
      "It came as far as the steps of {temple}. {who} told it to wipe its feet, and it thought better of it",
      "clean step",
      "scrubs one step of the temple",
    ),
  ],
  culprit: [
    l(
      "Riders from {enemy} had been seen that evening on the road to {neighbour} with torches, though the moon was full",
      "torch",
      "puts out a torch on the {neighbour} road",
    ),
    l(
      "A glove was found by {spot} that had been sewn in {enemy}. It fitted nobody in {town}, and everyone was made to try",
      "glove",
      "tries on a glove that does not fit",
    ),
    l(
      "Somebody from {enemy} had bought up the pigeons in the market that week. At dusk they came home, with fire on their feet",
      "pigeon",
      "lets a pigeon go by {spot} and waits for it to come home",
    ),
    l(
      "A pedlar from {enemy} had been selling lamp oil at half the price, and asking who lived where",
      "oil",
      "buys oil at twice its price",
    ),
    l(
      "From {neighbour} they saw {few} men on the hill, warming their hands. They were from {enemy}: one could tell by the hats",
      "hat",
      "burns a hat by {spot}",
    ),
    l(
      "A letter was found afterwards that said only: it is done. That is how they write in {enemy}",
      "letter",
      "burns a letter unread by {spot}",
    ),
    l(
      "There was a wind that night, and it came from {enemy}. For some people that was enough",
      "wind",
      "asks on every corner where the wind comes from",
    ),
    l(
      "{few} carts from {enemy} had left by {way} the evening before, with all their goods unsold",
      "unsold cart",
      "counts the carts that leave by {way}",
    ),
    l(
      "A man from {enemy} had asked what the houses were worth, and had whistled",
      "whistle",
      "whistles once by {spot}",
    ),
    l(
      "In {enemy} they had put candles in the windows that evening, and it was nobody's feast",
      "candle",
      "blows out a candle in somebody else's window",
    ),
    l(
      "A stranger with the accent of {enemy} had asked {who} for a light, and had been given one",
      "light",
      "refuses a light to a stranger, and then gives it",
    ),
  ],
  slight: [
    l(
      "An old woman had gone from door to door since noon asking for {water|bread|a bed}, and only {who} had given her any. {his} house was the one left standing",
      "cup",
      "leaves a cup and a loaf outside the door",
    ),
    l(
      "{who} had sworn a false oath by {spot} that morning, and was warm for the first time in years",
      "oath",
      "says one true thing aloud by {there}",
    ),
    l(
      "The bread for the dead had not been put out that year, because of the price of flour",
      "bread",
      "puts out bread for the dead, whatever flour costs",
    ),
    l(
      "Two neighbours had been at law for {few} years about the wall between their houses. It took both houses and left the wall",
      "wall",
      "leans on a wall by {spot} that holds nothing up",
    ),
    l(
      "The great tree by {spot} had been cut down that spring to make a table. The table caught first",
      "table",
      "waters the ground by {there} where nothing grows",
    ),
    l(
      "The bell had been sold to {neighbour} in a good year. They rang it there, when they saw the light",
      "bell",
      "goes to {neighbour} and rings the bell once",
    ),
    l(
      "{who} had turned a stranger's dog away from the door, and the dog had looked at the roof for some time",
      "dog",
      "lets a strange dog in for the night",
    ),
    l(
      "The lamp in the temple had been let go out to save oil. It was lit again that night",
      "lamp",
      "fills the lamp in the temple to the brim",
    ),
    l(
      "{who} had refused a light to a stranger at dusk, and the stranger had said that there would be enough later",
      "light",
      "gives a light to whoever asks",
    ),
    l(
      "The ovens had not been blessed that year. It was thought that they knew their work",
      "oven",
      "blesses every oven in the street",
    ),
    l(
      "The price of candles had been put up for the widows that winter. That night there was light for everybody",
      "candle",
      "gives a candle to a widow",
    ),
    l(
      "{who} had put out a neighbour's hearth in a quarrel, and it had only gone round by the back",
      "hearth",
      "carries embers to a neighbour's house",
    ),
    l(
      "The swallows' nests had been knocked down that spring because of the noise",
      "swallow",
      "counts the swallows' nests aloud",
    ),
  ],
  owed: [
    l(
      "The first people here had promised {water} something, and their grandchildren had forgotten what",
      "promise",
      "asks {water} what it was, and gets no answer",
    ),
    l(
      "{who} had taken water from it every day for {thirty|forty|sixty} years and never once said good morning",
      "good morning",
      "says good morning to {water}",
    ),
    l(
      "The mill had been built without asking {water}. It came up to ask about {mill}",
      "wheel",
      "stops {mill} for an hour",
    ),
    l(
      "The stones of {temple} had come out of {water}, and it came up to count them",
      "stone",
      "carries one stone back to {water}",
    ),
    l(
      "{who} had borrowed a bucket of it in a dry year, and had been reminded {few} times",
      "bucket",
      "pours a bucket back into {water}",
    ),
    l(
      "Every year until then they had thrown it a loaf. That year they had thrown it a smaller one",
      "loaf",
      "throws a loaf into {water}, and not a small one",
    ),
    l(
      "{who} had once asked it what it wanted, and had not stayed for the answer",
      "answer",
      "sits by {water} until dark and listens",
    ),
    l(
      "They had sold its fish since before anyone could count, and it came up to see what they had done with the money",
      "fish money",
      "throws a coin into {water} for a fish that was eaten long ago",
    ),
    l(
      "{who} had thrown a pebble into it as a child, and it came up to give it back",
      "pebble",
      "throws a pebble into {water} and steps back",
    ),
    l(
      "They had washed their shirts in it since the beginning, and nobody had asked whether it minded",
      "shirt",
      "wrings out a shirt by {water} and asks whether it minds",
    ),
    l(
      "{who} had promised it a daughter one night, to get across, and only ever had sons",
      "wedding",
      "is married to {water} until the evening",
    ),
    l(
      "The low fields had been lent to them by {water}, and they had begun to speak of them as theirs",
      "field",
      "asks {water} for the loan of a field",
    ),
  ],
  "owed:earthquake": [
    l(
      "The town had taken stone from under the hill for {ninety|a hundred|two hundred} years, and never asked whose roof it was",
      "roof",
      "carries a stone back to the hill",
    ),
    l(
      "Something had been asleep under {spot} since before the first house, and somebody had dropped a hammer",
      "hammer",
      "wraps a hammer in cloth and lays it by {there}",
    ),
    l(
      "{who} had dug a well too deep, and heard somebody down there say: that is far enough",
      "well",
      "lets down a rope into a well, stops short of the water and draws it up",
    ),
  ],
  "owed:eruption": [
    l(
      "{mountain} had been promised a goat every {few} years, and nobody had kept count",
      "goat",
      "leads a goat as far as the first ash and home again",
    ),
    l(
      "In {town} they had called it a hill for {few} generations, and to its face",
      "greeting",
      "greets {mountain} by its name and waits for an answer",
    ),
    l(
      "{who} had climbed up to look in, and had dropped a hat",
      "hat",
      "throws a hat towards {mountain}",
    ),
    l(
      "Somebody has a forge up there, and {town} had complained of the noise",
      "hammer",
      "strikes an anvil once, and calls up that it is no trouble",
    ),
    l(
      "{who} had lit a pipe at the top, and had knocked it out before leaving",
      "pipe",
      "smokes a pipe by {spot} and carries the ash home in a bag",
    ),
    l(
      "The first house in {town} was built of its stones, and {mountain} had never been thanked for them",
      "stone",
      "carries a stone as far as the mountain and says thank you",
    ),
  ],
  "owed:crossing": [
    l(
      "The bridge fell as often as it was built, until {who} asked {water} what it wanted. It wanted to be crossed for nothing on one day of the year",
      "free day",
      "is carried over the bridge for nothing",
    ),
    l(
      "{who} was the first to live across {water}. {he} had only gone over to fetch a hat",
      "hat",
      "throws a hat across {water}",
    ),
    l(
      "{who} carried a {chair|table|cradle} over {water}, sat down and said that {he} would wait. The others came over to see for what",
      "chair",
      "sits on a chair on the far bank until somebody asks",
    ),
    l(
      "The ferryman swore that a bridge would ruin him. He was right, and was given the first house on the other side",
      "ferry",
      "rows over {water} although there is a bridge",
    ),
  ],
  warned: [
    l(
      "The {cats|swallows|storks|rats} had left three days before. {heed}",
      "empty nest",
      "puts out food for the {cats|swallows|storks}",
    ),
    l(
      "A child had drawn {town} in the dust by {spot}, with half of its houses missing. {heed}",
      "drawing",
      "draws {town} in the dust by {there} and wipes it out",
    ),
    l(
      "{who} had carried {his} bed up to {spot} the evening before, and would not say why",
      "bed",
      "sleeps by {there}",
    ),
    l(
      "{who} had sold {his} house the day before, to the first who asked",
      "bargain",
      "sells a house for a penny, and has it back by noon",
    ),
    l(
      "A stranger had asked at every door that week how old the house was, and had written it down. {heed}",
      "list",
      "goes from door to door and asks how old each house is",
    ),
    l(
      "The wells had tasted of {taste} since spring. {heed}",
      "taste",
      "tastes the water of every well",
    ),
    l(
      "The bell had rung by itself at noon. {heed}",
      "bell",
      "holds the bell rope at noon so that it cannot ring",
    ),
    l(
      "{who} had dreamed it {few} nights running, and had told it at breakfast. {heed}",
      "dream",
      "has to tell a dream by {spot} before breakfast",
    ),
    l(
      "The almanac for that year had one page too many, and it was black. {heed}",
      "black page",
      "leaves one page of the almanac unread",
    ),
    l(
      "{who} had paid all {his} debts that morning, which {he} had never done before",
      "paid debt",
      "pays a debt that nobody remembers",
    ),
    l(
      "{?wine}A drunk had walked through {town} at midnight and said goodbye to every house. {heed}",
      "goodbye",
      "says goodbye to every house in one street",
    ),
    l("The cocks had crowed at midnight {few} nights running. {heed}", "cock", "wakes the cocks"),
    l(
      "No bread had risen in {town} since the new moon. {heed}",
      "flat loaf",
      "eats bread that has not risen",
    ),
    l(
      "The oldest cat in {town} had carried her kittens to {spot} the night before. {heed}",
      "kitten",
      "carries a kitten to {there} and back",
    ),
  ],
  hidden: [
    l(
      "{who} buried {hoard} {where} the night before, {lost}",
      "*",
      "digs one hole by {spot} and fills it in again",
    ),
    l(
      "The night before, {who} hid {hoard} {where}, {lost}",
      "*",
      "asks by {spot} whether it has been found",
    ),
    l(
      "{who} walked the children out by {way} along a rope, and told them that whoever spoke first had lost",
      "quiet game",
      "leads the children out by {way} along a rope, and nobody speaks",
    ),
    l(
      "{who} set the table for {few} and left the door open. They sat down and ate, and that street was left standing",
      "table",
      "sets one place too many and leaves the door open",
    ),
  ],
  sign: [
    l(
      "{arrival} {beast} {did}. {reading}",
      "*",
      "puts out a bowl for a beast that has not come back",
    ),
    l(
      "{who} threw {an axe|a spindle|a shoe} over {his} shoulder and said that they would live where it fell. They looked for it until dark",
      "throw",
      "throws a shoe over the roof nearest {spot}",
    ),
    l("{arrival} {beast} {did}. {reading}", "*", "leaves the gate of a field open for it"),
    l(
      "They had been told to stop where they heard a bell under the ground. Only {who} heard it, and {he} was tired",
      "bell",
      "lies down by {spot} with one ear to the ground",
    ),
    l("{arrival} {beast} {did}. {reading}", "*", "walks to {spot} and back on hands and knees"),
    l(
      "They let a blind horse choose at every fork of the road. It stopped here to eat, and the grass was good",
      "horse",
      "leads a horse to {spot} and lets it choose the way home",
    ),
    l(
      "The smoke of their fire went straight up here, and {who} had tried it on every hill since the thaw",
      "smoke",
      "lights a fire by {spot} and watches which way the smoke goes",
    ),
    l(
      "A child that had never spoken said its first word here, and the word was no",
      "first word",
      "asks the youngest child what is to be done, and does it",
    ),
    l(
      "They had all dreamed the same dream on the same night, except {who}, who kept the fire and was never told",
      "dream",
      "asks by {spot} what the dream was, and is not told",
    ),
    l(
      "The salt was spilled here, and fell in the shape of a house",
      "salt",
      "spills salt by {spot} and reads it",
    ),
    l(
      "{who} asked out loud whether this was the place, and something said yes. They never found out what",
      "question",
      "asks a question by {spot} and waits for a yes",
    ),
  ],
  "sign:faith": [
    l(
      "The first to preach it here asked only for the use of a doorstep. By winter the door stood open, and by spring the house was too small",
      "doorstep",
      "sweeps a doorstep by {spot} that is not their own",
    ),
    l(
      "Two prayers were said by {spot} on the same morning, one of each kind. It rained on one side of the road",
      "dry side",
      "walks to {there} on the dry side of the road",
    ),
    l(
      "{who} had gone to {neighbour} to argue against the new faith, and came home having lost",
      "argument",
      "argues the other side by {spot} until noon",
    ),
    l(
      "The new hymn came by {way}, with a {pedlar|bride|shepherd} who hummed it. Nobody could get the tune out of their heads",
      "tune",
      "hums the tune by {spot} until somebody asks for quiet",
    ),
    l(
      "They had agreed to try the new prayers for one winter. Nobody has said yet that the winter is over",
      "long winter",
      "asks by {spot} whether it is spring",
    ),
    l(
      "The roof of {temple} leaked on one side, and the new prayers were being said on the other",
      "leak",
      "stands for an hour on the wet side of {temple}",
    ),
    l(
      "{who} lost a bet with a preacher from {neighbour}, and kept {his} word. The others had all bet on {him}",
      "bet",
      "makes a bet by {spot} and loses it",
    ),
    l(
      "The old prayers had been said by {spot} every morning. One morning {who} noticed that {he} was saying the new ones",
      "slip",
      "says the old prayers by {there}, once and quietly",
    ),
    l(
      "The geese stood still by {spot} whenever the new prayers were said, and nobody had ever got them to do that",
      "goose",
      "says a prayer to the geese",
    ),
    l(
      "{who} kept both faiths for a year, one on each side of the house. In spring only one side had swallows",
      "swallow",
      "looks under the roof for swallows",
    ),
    l(
      "There was a line in the new prayers about sore feet, and people felt that somebody had been listening",
      "sore foot",
      "washes the feet of whoever has walked farthest",
    ),
    l(
      "{who} asked the keepers of the old prayers a question, and they are still looking it up",
      "question",
      "asks a question in the temple that has no answer",
    ),
    l(
      "It was {who} who put the new prayers into plain words, and left out what was difficult",
      "missing line",
      "leaves a line out of the prayers",
    ),
  ],
  chance: [
    l(
      "They meant to stay one night. In the morning an axle was broken, and by the time it was mended the barley was up",
      "axle",
      "greases an axle by {spot}",
    ),
    l(
      "They had been looking for {neighbour} and had been told wrong. {who} was the first to notice, and said nothing until the roofs were on",
      "wrong turning",
      "asks for the way to {neighbour} and is sent the wrong way",
    ),
    l(
      "They stopped for an hour so that {the oxen|the children|the old people} could sleep, and nobody had the heart to wake them",
      "hour",
      "sleeps for an hour by {spot} at noon, and may not be woken",
    ),
    l(
      "{who} had put down an anvil here to change hands, and could not lift it again",
      "anvil",
      "lifts an anvil by {spot}, or tries to",
    ),
    l("They stopped here to wait for the others. The others are expected"),
    l(
      "{who} said that it looked like rain. It did not rain for {few} weeks, and by then there were roofs",
      "cloud",
      "looks up by {spot} and says that it will rain",
    ),
    l(
      "The wheel came off here and rolled down to {water}. They built the first house where it lay",
      "wheel",
      "rolls a wheel down to {water}",
    ),
    l(
      "They had agreed to turn back in the morning. It was a very good evening",
      "evening",
      "says by {spot} after dark that it is time to turn back",
    ),
    l("{who} had the map, and held it upside down", "map", "reads a map upside down by {spot}"),
    l(
      "{?river}{water} was too high to cross that week. It went down, and they did not",
      "high water",
      "waits an hour by {water} for it to go down",
    ),
    l(
      "A cow calved here, and by the time the calf could walk there was a fence",
      "calf",
      "leads a calf once round {spot}",
    ),
    l(
      "{who} had lost the key to the chest with the map in it. It was found {few} years later, in the lock",
      "key",
      "looks for a key by {spot} that is in the lock",
    ),
    l(
      "They stopped to bury the oldest of them, and nobody wanted to be the first to turn away",
      "first grave",
      "is the last to leave the burial ground",
    ),
    l(
      "{who} had put bread in to bake, and they had to wait for it. After that it seemed a pity to waste the oven",
      "oven",
      "bakes a loaf for the road and eats it at home",
    ),
    l(
      "The cart with the tools went first, and it got stuck. The ones behind began to build",
      "cart",
      "pushes a cart that is not stuck",
    ),
    l(
      "{who} met a shepherd here and would not go on, and {he} was carrying the cooking pots",
      "cooking pot",
      "carries a cooking pot to {spot} and will not go on",
    ),
    l(
      "They argued about left and right until the rains came",
      "argument",
      "argues by {spot} about left and right until somebody brings soup",
    ),
  ],
  single: [
    l(
      "There was one house first, and in it {who}, who owed money in every other town",
      "debt",
      "pays one penny to a stranger",
    ),
    l(
      "Two sisters came first and quarrelled on the way, and built as far apart as they could still see each other's smoke",
      "smoke",
      "lights a fire at each end of the town",
    ),
    l(
      "{who} came here to be alone. The others came to ask how that was done",
      "peace",
      "is left alone for a day",
    ),
    l(
      "First there was {who} with a goat, and they did not get on. The second house was the goat's",
      "goat",
      "gives a goat a bed for the night",
    ),
    l(
      "{who} built the first {few} houses alone, and lived in each of them in turn so as not to be lonely",
      "first house",
      "sleeps in {few} houses in {few} nights",
    ),
    l(
      "{who} had been sent ahead to cook soup for the others. By the time they came there was a house round the pot",
      "pot",
      "cooks soup for people who are not coming",
    ),
    l(
      "There was an inn here before there was a town. {who} kept it, and complained of the quiet",
      "empty inn",
      "complains of the quiet by {spot}",
    ),
    l(
      "{who} had been sent away from {neighbour} for a year, and lost count",
      "long year",
      "counts the months aloud and leaves one out",
    ),
    l(
      "{who} had bet that {he} could stay here for one winter. {he} won, and nobody came to pay",
      "bet",
      "asks by {spot} for money that is owed",
    ),
    l(
      "First there was {who}, who had lost a cow here and was waiting for it",
      "cow",
      "calls a cow by {spot} that does not come",
    ),
    l(
      "Two brothers shared out the land. The elder took the sunny side and the younger took the well, and after that they had to be civil",
      "well",
      "asks a neighbour for water, and has to be civil about it",
    ),
    l(
      "{who} sold the same field to {few} families. None of them would leave, and that was the first street",
      "field",
      "sells the same field twice",
    ),
    l(
      "{who} built a door first, and then had to put a house behind it",
      "door",
      "knocks at a door that stands by itself",
    ),
    l(
      "{who} had quarrelled with all of {neighbour} and moved out here. They came after {him} to have the last word",
      "last word",
      "has the last word by {spot}, whatever is said",
    ),
    l(
      "{who} had been left here as a joke. The others came back {few} years later to explain it",
      "joke",
      "is left alone by {spot} as a joke, and fetched",
    ),
    l(
      "There was one tree here, and {who} sat under it until there was a town",
      "tree",
      "sits by {spot} until somebody builds something",
    ),
    l(
      "{?river}{who} had set out to see where {water} came from, and got as far as this",
      "long walk",
      "sets out to see where {water} comes from, and is back for supper",
    ),
  ],
  named: [
    l("{noun-tale}. {adjective-tale}", "name", "says the name aloud by {spot}, slowly"),
    l("{adjective-tale}", "name", "is asked what the name means, and may not answer"),
    l("{noun-tale}", "name", "writes the name in the dust by {spot}"),
    l("{adjective-tale}", "name", "says the name {few} times without breathing"),
  ],
  "single:newcomers": [
    l(
      "{Two sisters|Two brothers|A widow and her mother} came out of {other} with a hen and a bag of seed, and the whole quarter is descended from them",
      "hen",
      "carries a hen once round the quarter",
    ),
    l(
      "They came from {other} with the doors of their houses on their backs, and built houses to fit the doors",
      "door",
      "carries a door through the quarter",
    ),
    l(
      "{?after-flood}They came from {other} with boats on their carts, in case. The boats are in the roofs now",
      "boat",
      "caulks a roof beam",
    ),
    l(
      "{?after-flood}They came from {other} still wet, and slept in the lofts for {few} years although the floors were dry",
      "loft",
      "sleeps in a loft",
    ),
    l(
      "{?after-fire}They came from {other} smelling of smoke, and for a year nobody would lend them a light",
      "light",
      "asks for a light at {few} doors",
    ),
    l(
      "{?after-fire}They came from {other}, where it had burned, and dug {few} wells before they built one house",
      "well",
      "draws a bucket from every well in the quarter",
    ),
    l(
      "{?after-flood}They came from {other}, and set a bowl of water on every floor to see which way it ran. They stayed where it did not",
      "bowl",
      "sets a bowl of water on the floor and watches it",
    ),
    l(
      "{?after-flood}They came from {other} carrying one table. It was the only thing that the water had given back",
      "table",
      "eats at a table in the street",
    ),
    l(
      "{?after-flood}They went from {other} from door to door and asked for a hill. This was the nearest thing to one",
      "hill",
      "asks at {few} doors for a hill",
    ),
    l(
      "{?after-fire}They came from {other} with a cat that would not go near a stove. The quarter was built round the cat",
      "cat",
      "lets a cat choose where to sit",
    ),
    l(
      "{?after-fire}They came from {other} and would have no more thatch. For {few} years they sat under the sky and argued about tiles",
      "tile",
      "lays one tile on a roof that is finished",
    ),
    l(
      "{?after-fire}They came from {other} with their own fire in a pot, because they trusted nobody else's",
      "pot",
      "carries a pot of embers through the quarter",
    ),
    l(
      "They came from {other} by two roads, after a quarrel, and met here",
      "quarrel",
      "walks round the quarter one way and meets somebody who went the other",
    ),
    l(
      "They came from {other} for a funeral, and there was so much to eat that they stayed",
      "funeral",
      "lays a place at table for somebody who is not dead",
    ),
    l(
      "{?after-sack}They came from {other} with the key to a gate that was no longer there",
      "key",
      "tries a key in every door of the quarter",
    ),
    l(
      "{?after-conquest}They came from {other} by night, because the new lord had counted the {windows|chimneys|geese}",
      "count",
      "counts the {windows|chimneys} of the quarter and says a wrong number",
    ),
    l(
      "{?after-end}The last to leave {other} took the bell with them. It is rung on still days, in case anyone is left there to hear it",
      "bell",
      "rings the bell and listens",
    ),
    l(
      "{?after-raid}They came from {other} with a door on their cart. It was the only one that had been left to them",
      "door",
      "knocks at a door by {spot} that has no house",
    ),
    l(
      "{?after-eruption}They came from {other} as grey as statues, and were stood in the rain until somebody knew them",
      "rain",
      "stands in the rain with a grey face until somebody says a name",
    ),
    l(
      "{?after-earthquake}They came from {other}, and slept out of doors for a year, to be on the safe side",
      "bed",
      "sleeps out of doors",
    ),
    l(
      "They were given the field that nobody wanted, and asked what was wrong with it. They have not been told yet",
      "field",
      "asks at {spot} what is wrong with the field",
    ),
  ],
  "chance:newcomers": [
    l(
      "They came from {other} and asked for room for one night. In their quarter they will tell you that it is still that night",
    ),
    l(
      "They were on their way from {other} to somewhere better, and {who} told them that this was it",
      "welcome",
      "stands by {way} and tells one stranger that this is it",
    ),
    l(
      "They had been told in {other} that they would be sent for. The carts are kept greased",
      "cart",
      "greases the wheels of a cart that goes nowhere",
    ),
    l(
      "They came from {other} for the market, and it rained. {who} lent them a barn, and has not had it back",
      "barn",
      "asks for the barn back",
    ),
  ],
  "chance:court": [
    l(
      "The court of {realm} stopped in {town} for one night because of the rain. It rained for {few} weeks, and by then they had built a hall to wait in",
      "rain",
      "looks out of a window of the hall and says that it is stopping",
    ),
    l(
      "The court of {realm} was on its way to {neighbour} with {few} carts of papers. One was lost here, and they have been looking for it since",
      "cart",
      "looks for a cart by {way}",
    ),
    l(
      "{who} had told the court of {realm} that the air was better in {town}. {he} had never been anywhere else",
      "air",
      "opens a window and praises the air",
    ),
  ],
  "chance:harbour": [
    l(
      "The first ship to lie here had lost its way. The master said that it was a harbour, so as not to say the other thing, and sent for the rest",
      "lost ship",
      "asks a ship's master where he thinks he is",
    ),
    l(
      "{who} tied a boat to a post by the shore to see whether anyone would steal it. In the morning there were {few}",
      "post",
      "ties a boat to a post and does not look round",
    ),
    l(
      "A ship was wrecked here with {few} hundred {doors|barrels|coils of rope} in it, and it seemed a waste",
      "wreck",
      "nails a plank to a door by {spot}",
    ),
  ],
  "chance:craft": [
    l(
      "The first {trade} here could not work with anyone watching, and built where nobody passed. The others came to see why",
      "shutter",
      "works for a day behind closed shutters",
    ),
    l(
      "The {trades} were sent to the edge of the town because of the {nuisance}, and the town has since come after them",
      "{nuisance}",
      "stops work at noon so that people can hear the difference",
    ),
    l(
      "There were two {trades} here who did not speak to each other. Everybody else settled in between, to carry the messages",
      "message",
      "carries a message across the street",
    ),
    l(
      "The {trades} came because nobody else wanted to live here. Now nobody else can",
      "low rent",
      "pays a penny in rent, and is given a receipt",
    ),
    l(
      "The {trades} were let in for a year, on trial. The year has been counted {few} times, and each time a day was missing",
      "missing day",
      "counts the days of the year aloud and leaves one out",
    ),
    l(
      "The first {trade} here had promised to tell the secret of it to whoever lived next door",
      "secret",
      "is told the secret, and that there is none",
    ),
  ],
  won: [
    l(
      "{lord} promised {town} a market when somebody there could bring {lord-him} a thing that had never been bought or sold. {who} brought an apology",
      "apology",
      "opens the market with an apology",
    ),
    l(
      "{lord} had lost at dice to {who}, and had nothing else to hand",
      "dice",
      "throws dice for the first stall",
    ),
    l(
      "{lord} was thirsty, and {who} had a cup. The market was given before the cup was handed over",
      "cup",
      "opens the market with a cup of water",
    ),
    l(
      "{lord} wanted to buy a goose from {who}, who said that there was no market here to sell it in. It was a very good goose",
      "goose",
      "opens the market by selling a goose",
    ),
    l(
      "{lord} asked for the way to the market every time {lord-he} came through {town}. In the end it was easier to hold one",
      "way to market",
      "asks for the way to the market in the middle of it",
    ),
    l(
      "{who} walked beside {lord} for {few} days with one question. On the last day {lord-he} said yes without hearing it",
      "question",
      "asks one question on market day, and is told yes",
    ),
    l(
      "{lord} had asked for a tax in eggs, and {town} sent them all on the same morning. The market was meant to get rid of them",
      "egg",
      "pays for the first stall in eggs",
    ),
    l(
      "{who} sent {lord} a cheese every year with a letter. One year there was only the letter",
      "cheese",
      "carries a cheese round the market and sells it to nobody",
    ),
    l(
      "The market was given for one year. {who} is said to have kept the calendar",
      "calendar",
      "asks what year it is, and is told the wrong one",
    ),
    l(
      "{neighbour} had asked for the market first. The messenger stopped in {town} for the night, and {who} told him stories until he had forgotten which name it was",
      "spare bed",
      "makes a bed for a messenger who does not come",
    ),
  ],
  overnight: [
    l(
      "{wall} had been there all along, they say, and one morning somebody cut the ivy",
      "ivy",
      "cuts a branch of ivy by {spot}",
    ),
    l(
      "{wall} was put up by an army that wanted to keep {town} in. When it left, nobody took it down",
      "wrong side",
      "knocks on the wall from the inside",
    ),
    l(
      "{wall} was begun at {few} ends at once, and nobody had measured. It met by {spot}, with a hand to spare",
      "spare hand",
      "measures the wall by {there} and gets it wrong",
    ),

    l(
      "{wall} was built in one night. Everyone had been told to bring one {stuff} to {spot}, and nobody had been told why",
      "{stuff}",
      "brings a {stuff} to {there} and is not told why",
    ),
    l(
      "{?stone}Every house gave its doorstep to the wall, which is why the oldest houses in {town} have none",
      "doorstep",
      "steps high over a doorstep that is not there",
    ),
    l(
      "{wall} went up while the elders were still discussing it. {who} had simply begun",
      "beginning",
      "lays a {stuff} by {spot} and says nothing",
    ),
  ],
  price: [
    l(
      "{wall} was to be as high as the house of {who}. The house was taken down to measure it, and is in there somewhere",
      "house",
      "knocks on the wall and waits to be let in",
    ),
    l(
      "{wall} was built without a gate, because nobody had said anything about a gate. {who} came home late that evening",
      "late gate",
      "comes home late and knocks at the wall",
    ),
    l(
      "The builders of {wall} were paid by the day, which is why it is so thick",
      "day's pay",
      "is paid for a day by {spot} and does nothing",
    ),

    l(
      "What went up by day lay on the ground each morning, until {who} built {his} own shadow into it",
      "shadow",
      "stands by the wall at noon, when there is no shadow",
    ),
    l(
      "{wall} fell down three times. It stood the fourth time, when {who} had laid {his} ring under it",
      "ring",
      "lays a ring at the foot of the wall and takes it back in the morning",
    ),
    l(
      "The {stuff}s were lent by {neighbour}, which has asked for them back every spring since",
      "loan",
      "goes to {neighbour} and says: next spring",
    ),
    l(
      "Every family gave a silver spoon for {wall}. {who} gave a neighbour's",
      "spoon",
      "gives away a spoon that belongs to somebody else",
    ),
    l(
      "The one who built {wall} asked for whoever went through the gate first. {who} sent out a pig",
      "pig",
      "drives a pig out by {way} before anybody else",
    ),
    l(
      "{who} sold {his} laugh to pay for the last of {wall}, and lived to hear it in other houses",
      "laugh",
      "keeps a straight face by {spot} until noon",
    ),
    l(
      "The {stuff}s ran out by {spot}, and they used what there was. There is a stove in {wall}, and half a cradle",
      "stove",
      "knocks on the wall by {spot} where it sounds hollow",
    ),
  ],
  "single:walls": [
    l(
      "{who} had wanted a wall round {his} garden, and was bad at judging distance",
      "garden",
      "plants a bean at the foot of the wall",
    ),
    l(
      "{who} had bet that {he} could shut the whole town in. {he} won, and was outside",
      "bet",
      "is locked out for a night, and let in with a cheer",
    ),

    l(
      "{who} built {wall} alone, they say, because {he} had been told that it could not be done and had not listened to the rest",
      "deaf ear",
      "is told that it cannot be done",
    ),
    l(
      "{who} had begun {wall} as a fence for {few} goats, and nobody had told {him} to stop",
      "goat",
      "walks a goat once round the wall",
    ),
    l(
      "{wall} was paid for by {who}, who had money and was afraid of geese",
      "goose",
      "chases a goose out by {way}",
    ),
    l(
      "{who} carried one {stuff} to {spot} to sit on, and somebody put another beside it",
      "seat",
      "carries a {stuff} to {spot} and sits down on it",
    ),
    l(
      "{who} had promised {his} mother to keep the wind out",
      "wind",
      "stands by the wall in a wind and says that there is none",
    ),
    l(
      "{who} drew the line for {wall} with a stick, walking backwards, and fell into the ditch. It bends there to this day",
      "bend",
      "walks backwards along the wall until somebody laughs",
    ),
    l(
      "{who} counted the {stuff}s of {wall} aloud, and nobody liked to stop before {he} did",
      "count",
      "counts {stuff}s aloud until somebody says that it is enough",
    ),
  ],
  "price:landmark": [
    l(
      "The one who built {landmark} was asked at the feast whether {he} could build another as good. {he} said yes, and was not seen again",
      "answer",
      "is asked the same question, and says no",
    ),
    l(
      "{landmark} would not stand until {who} gave it {his} name. {he} was called nothing at all from then on, and answered to it",
      "name",
      "goes without a name for a day",
    ),
    l(
      "One stone was missing at the end, and {who} gave {his} hearth for it. The house was cold ever after, and {landmark} never has been",
      "hearth",
      "lays a hand on {landmark} to feel whether it is warm",
    ),
    l(
      "{?bridge}{landmark} was built from both banks by two brothers who did not speak to each other. It meets in the middle, almost",
      "gap",
      "jumps over the middle of the bridge",
    ),
    l(
      "{?standing-stones}The stones of {landmark} were {few} wedding guests who would not go home. One of them is still warm",
      "last guest",
      "lays a hand on each of the stones",
    ),
    l(
      "{?monastery}The first to live in {landmark} had sworn not to speak until it was finished, and so nobody told the builders that they held the plan upside down",
      "plan",
      "says nothing until noon",
    ),
    l(
      "{?statue}{who} sat for {landmark}, because the ruler had no time. The ruler never came to look, and {he} never said a word",
      "likeness",
      "stands before {landmark} and makes the same face",
    ),
    l(
      "{?observatory}{who} counted the stars from {landmark}, and came to one more than the night before. Nobody has found the mistake",
      "count",
      "counts the stars and adds one",
    ),
  ],
  "chance:landmark": [
    l(
      "{landmark} was meant for {neighbour}. The stones were unloaded in {town} by mistake, and nobody would load them again",
      "cart",
      "loads one stone on a cart and unloads it again",
    ),
    l(
      "{?house}{landmark} was begun as a {barn|stable|bath house}, and nobody told the builders when to stop",
      "barn",
      "carries one bundle of hay to {landmark}",
    ),
    l(
      "{landmark} stands where {who} put down a stone that {he} had carried from {neighbour} for a bet",
      "bet",
      "carries a stone from {neighbour} for a bet",
    ),
    l(
      "{?lighthouse}{who} kept a light there for somebody who was late. Ships began to steer by it",
      "lamp",
      "lights a lamp by the shore for somebody who is late",
    ),
    l(
      "{?tomb}There is nobody in {landmark}, they say. The one it was built for got up on the third night and walked home to {neighbour}",
      "empty bed",
      "knocks at {landmark} and waits",
    ),
    l(
      "{?castle}{landmark} was built to face the other way. {who} had held the drawing against the light",
      "drawing",
      "holds a drawing up to the light",
    ),
    l(
      "{?arena}The first to win in {landmark} was a bear. It was given the wreath, and ate it",
      "wreath",
      "wears a wreath of bread, and eats it",
    ),
    l(
      "{?statue}{landmark} was cast with the hand pointing the way to {neighbour}. It was set up the wrong way round, and {who} followed it",
      "wrong way",
      "walks where the statue points until there is no more road",
    ),
  ],
  "overnight:landmark": [
    l(
      "In the evening {landmark} was not there, and in the morning it was. {who} had heard hammering, and turned over",
      "hammering",
      "knocks {few} times on a wall by {spot} after midnight",
    ),
    l(
      "{landmark} was built in a night by {few} strangers, who asked for breakfast and were told that it was early. One corner is not finished",
      "breakfast",
      "brings a breakfast to {landmark}, and in time",
    ),
  ],
};

/** The smaller tables the lines above draw from, by the slot that names them. */
export const TABLES: Record<string, readonly string[]> = {
  /** What a family has of it to this day. */
  honour: [
    "has never paid for bread since",
    "is still served first at the market",
    "still speaks last at a wedding",
    "is not to be asked about it",
    "still has the first seat by the stove",
    "is still greeted twice",
    "is always asked to go in first",
    "is not lent money on that day",
    "pays no toll at the gate, and has never asked why",
    "may keep a hat on in the temple",
    "is never seated with its back to the door",
    "gets the crust of the first loaf",
  ],
  /** Why somebody opened the gate. */
  motive: [
    "whose {daughter|son|brother} was held in the camp",
    "who had been refused a seat at a {wedding|funeral}",
    "who had buried {two|three} children that winter",
    "who had been promised that nobody would be hurt",
    "who had lost a quarrel about a hedge",
    "to whom the town had owed money for years",
    "who had bet that it could not be done",
    "who wanted the house next door",
    "for a purse that turned out to be full of gravel",
    "who only wanted to sleep",
    "who had an opinion on the matter and had not been asked for it",
    "who came from {neighbour} and had never been allowed to forget it",
  ],
  fate: [
    "{he} was paid at the gate, and buried by it",
    "{he} lived to be ninety, and nobody ever sat down beside {him}",
    "Nobody ever saw {him} spend the money",
    "They thanked {him} first, and hanged {him} second",
    "{he} has no grave in {town}. They will show you where it is not",
    "{his} house was given to the pigs, and the pigs would not stay",
    "Asked for the reason, {he} always gave another one",
  ],
  outcome: [
    "By morning they were gone",
    "An army that had eaten its horses thought about that for a night, and went home",
    "The camp did the sum, and packed",
    "After that their captain could not keep them there",
    "They left the next day, and left the tents",
    "They went home and told it as a victory",
    "It is said that they cheered before they went",
    "They had come for a war, and this was something else",
  ],
  heed: [
    "People remarked on it, and went on with supper",
    "It was put down to the weather",
    "Somebody said what it meant, and was asked to sit down",
    "There was a meeting about it, and a second one was agreed on",
    "The children understood it, and were not asked",
    "It was thought to be a good sign",
    "Everybody told everybody, and each thought that the others would do something",
    "It was written down, and the paper was used to light a stove",
    "Only {who} packed",
  ],
  where: [
    "by {spot}",
    "under the road to {neighbour}",
    "in a grave with another name on it",
    "where {stream} is deepest",
    "in a field that was ploughed the next day",
  ],
  lost: [
    "and did not live to be asked",
    "and in the morning could not find the place",
    "and told one other, who was dead by noon",
    "and would only ever say that it was close",
    "and moved it again the night after, to be safe",
    "and is still being asked",
  ],
  arrival: [
    "The first families had been on the road for {a year and a day|two summers|forty days} when",
    "They had {two|three|five} carts left and one wheel to spare when",
    "They had been told to go on until somebody stopped them. Here",
    "They had agreed to stop where the salt ran out. It ran out here, and",
    "They had asked everyone for the way and been told something different each time, until",
    "They were looking for nothing in particular when",
    "It was getting dark, and nobody wanted to be the first to say so, when",
  ],
  did: [
    "lay down in front of the carts",
    "crossed the road three times",
    "looked at them as if they were late",
    "stood in the road and would not move",
    "drank from their last bucket",
    "walked ahead of them for a day and then sat down",
  ],
  reading: [
    "They waited for it to go, and built while they waited",
    "They took it for an answer",
    "Nobody had a better idea",
    "They built round it",
    "{who} said that this was it, and sat down too",
    "They have looked for another ever since, to ask what it meant",
    "They argued about it for {few} years, and by then there were houses",
  ],

  /** What a name is said to come from, by its adjective. */
  "adjective:colour": [
    "The {noun} was {adjective} on the day they came, and has not been {adjective} since. By then it had its name",
    "There were two of them once, so this one was called the {adjective} {word}. Nobody can say where the other went",
    "{who} swore that the {noun} was {adjective}. {he} had only seen it by night, but the others were tired of arguing",
    "They had agreed to name it after the first thing that was {adjective}. It took {who} all day to find one",
    "The {noun} is {adjective} for one hour in the evening. They came in the evening",
    "It had been foretold to {who} at a market that {he} would live where the {noun} was {adjective}. It was foretold to everybody that day",
  ],
  "adjective:size": [
    "It is {adjective} only beside the one they had left, and nobody living has seen that one",
    "{who} was sent ahead to look at it, and came back after three days with one word: {adjective}",
    "There were two of them once, so this one was called the {adjective} one. Nobody can say where the other went",
    "Everyone was asked what to call it, and {who} said {adjective}, because it was the shortest word anybody had offered",
    "They had nothing to measure it with but {who}, and {he} said {adjective}",
  ],
  "adjective:feel": [
    "{who} slept there for one night, and in the morning said one word: {adjective}",
    "{who} was sent ahead to look at it, and came back after three days with one word: {adjective}",
    "It was {adjective} for one winter only, and that was the winter in which it was named",
    "{who} put a hand on it and said {adjective}, and nobody else wanted to try",
  ],
  "adjective:new": [
    "It was to be called new only until somebody thought of a name",
    "There was one before it, they say, and whoever asks where is given something to eat",
  ],
  "adjective:old": [
    "It was called old on the day it was built. {who} was asked why, and said: wait",
    "They called it old from the first day, so that nobody would ask how long they had been there",
  ],
  "adjective:lost": [
    "{who} found it by losing the way, and could never afterwards show anyone how it was done",
    "It was called lost because {who} had lost it at dice before it was built, and won it back afterwards",
  ],
  "adjective:hidden": [
    "Nobody could find it a second time until {who} lit a fire there and would not let it go out",
    "It was called hidden so that nobody would look for it. It is on every map",
  ],
  "adjective:lonely": [
    "There was nobody within {few} days' walk. {who} called that peace for a year, and lonely after that",
    "{who} named it on the first evening. {he} was offered another word in the morning, and kept to this one",
  ],
  "adjective:sacred": [
    "They had been told that nobody might live here. They built with their backs to it, and nothing has been said so far",
    "{who} took off {his} shoes there because they hurt, and the others did the same",
  ],
  "adjective:fair": [
    "They agreed to call it fair before any of them had seen it in winter",
    "{who} called it fair, and was asked: compared with what? {he} was still thinking about it when the roofs were on",
  ],
  "adjective:iron": [
    "They had lost every nail on the way but one, and it is somewhere in the first house",
    "{who} hung an iron pot there on the first evening. The pot is gone, and the hook is not talked about",
  ],

  /** What a name is said to come from, by its noun. */
  "noun:water": [
    "They were to walk until the water answered. It answered here, and {who} would never repeat what it said",
    "The {noun} had no name and they had no roof. It was settled in an evening",
    "They dug for water where {who} told them to, and found sand. Then they dug where the dog lay",
    "The {noun} was the only thing here that was doing anything, so they called the place after it",
    "They followed the {noun} for a day to see where it went, and it did not seem to be in a hurry",
    "It was the first water in {few} days, and {who} would not come out of it",
  ],
  "noun:crossing": [
    "The {noun} was here before there was anyone to cross it, and nobody has said who that was for",
    "An ox knew the {noun} and they did not, so it was given the first stall",
    "They crossed the {noun} {few} times before they agreed on a side",
    "{who} went in first to see how deep it was, came out on the other side, and would not come back",
  ],
  "noun:wood": [
    "{who} stuck {his} staff in the ground for the night. In the morning it had leaves, and nobody liked to pull it out",
    "They asked the wood for leave to cut it, and took its silence for a yes",
    "They left one tree standing so as to find the way back. Nobody has gone back",
    "{who} went into the wood to fetch a pole, and came back in the evening with the idea of a house",
  ],
  "noun:height": [
    "They had been told that the {noun} walks at night, so {who} tied a goat to it",
    "They climbed the {noun} to see where they were going, saw how far it was, and came down again",
    "From the {noun} they could see where they had come from. Nobody was following, so they stopped",
    "{who} said that there would be a better view from the top, and that the carts could wait",
  ],
  "noun:field": [
    "The barley was standing when they came, and there was nobody to ask",
    "{who} was given as much land as {he} could walk round in a day. The edge is still crooked where {he} got tired",
    "They ploughed one furrow to see what the ground was like, and it seemed rude to stop",
    "{who} asked whose {noun} it was, and nobody said anything, so {he} sat down",
    "They slept in the open for a month, because nobody wanted to be the first to put a post in it",
  ],
  "noun:dwelling": [
    "There was one hearth here when they came, with the ash still warm. They waited a year for somebody to come back to it, and then built the rest",
    "They had carried the fire all the way in a pot, and set it down here because {who} could not hold it any longer",
    "The first door was up before the first wall, and {who} knocked before going in",
    "They called it that on the first evening, when there was one roof and {few} people under it",
    "There was a wager about who would have a roof first. {who} won it with a cart turned upside down",
    "{who} would not sleep another night in a cart, and said so until there was a wall to say it to",
  ],
  "noun:coast": [
    "They burned the boats on the first evening, so that nobody could talk of going home. {who} had hidden an oar",
    "The tide went out from under their boats while they slept, and has not come so far in again",
    "They had only put in for water. {who} asked who would like to go on, and it was a long time ago",
    "{who} tied up the boat with a bad knot, and in the morning that settled it",
    "They had meant to sail on with the tide, and argued about which one",
  ],

  /** Who keeps a custom. */
  whoever: [
    "the youngest {trade}",
    "the oldest {trade}",
    "somebody",
    "a child who cannot count yet",
    "whoever was married last",
    "whoever moved here last",
    "the last one awake",
    "the oldest of the {family} family",
    "one of the {family} family",
    "a stranger, if one can be found,",
    "whoever lives nearest",
  ],
  when: [
    "{?any-hour}on the longest night of the year",
    "{?any-hour}on the shortest night of the year",
    "{?market}on the eve of the spring market",
    "{?cold}when the first snow has fallen",
    "every seventh year",
    "on the first day of harvest",
    "before every wedding",
    "on the day of the dead",
    "at the first new moon of the year",
    "{?river}whenever {water} rises",
    "on the morning after a storm",
    "on the day, or what they take for it,",
  ],
  /** When nobody of a trade works. */
  day: [
    "on that day",
    "on the day of the dead",
    "on the first day of harvest",
    "at the first new moon of the year",
    "on the eve of a wedding",
  ],
  tail: [
    "",
    "",
    "",
    ", whatever the weather",
    ", and is given a loaf for it",
    ", and is not thanked",
    ", and must not laugh",
    ", and goes home by another way",
    ", and nobody asks why",
  ],
  lane: ["lane", "corner", "yard", "passage", "flight of steps"],

  /** What a story leaves in the talk of the place, by what was changed. */
  "means:betrayal": [
    "a favour that somebody else pays for",
    "a thing done for a good reason and never forgiven",
  ],
  "means:trick": ["anything that works only once", "a bluff that nobody dares to call"],
  "means:denied": ["what everybody knows and nobody says", "a straight answer to another question"],
  "means:guest": ["a visitor who stays too long", "company that is better not refused"],
  "means:wonder": ["luck that should not be tried twice", "anything that stops just in time"],
  "means:culprit": ["a proof that fits too well", "blame that was looked for"],
  "means:slight": ["a bill that comes late", "a small thing that costs a great deal"],
  "means:owed": ["a debt that nobody can read", "anything borrowed and forgotten"],
  "means:warned": ["good advice", "anything that is understood a day late"],
  "means:hidden": ["whatever cannot be found when it is wanted", "a secret with one owner"],
  "means:sign:faith": ["a change that nobody noticed in time", "an old habit with a new reason"],
  "means:wonder:faith": ["a thing that only one person has seen", "an answer without a question"],
  "means:wonder:siege": ["luck that nobody should count on", "a guest who leaves by himself"],
  "means:single:walls": [
    "a thing done because nobody said why not",
    "work that was meant to be small",
  ],
  "means:denied:conquest": ["what everybody knows and nobody says", "a yes that means no"],
  "means:sign": ["a reason thought of afterwards", "whatever stands in the way and stays there"],
  "means:chance": ["a mistake that has gone on for too long to be put right", "a short stop"],
  "means:single": ["a family that has got out of hand", "a small beginning"],
  "means:overnight": ["work that nobody will admit to", "anything finished before it was paid for"],
  "means:price": ["something that was paid for twice", "a bargain that stops being one"],
  "means:won": ["a bargain", "a present with a string to it"],
  "means:named": ["an answer to a question that nobody asked", "a long story"],
};

/** What is left of a story: a custom, a saying, a corner that has its name, a thing that is kept. */
export const TRACES: readonly string[] = [
  "{when} {whoever} {rite}{tail}",
  "In {town}, “{owned}” means {means}",
  "{?short}{whoever} still {rite} {when}",
  "There is a {lane} by {there} called {Owned}, and strangers ask why",
  "{when} {whoever} {rite}{tail}",
  "{?kept}{few} families in {town} have {owned} at home, and do not visit each other",
  "No {trade} in {town} {act} {day}",
  "In {town} they call {means} “{owned}”",
  "{?short}{whoever} {rite} {when}{tail}",
  "The {lane} by {there} is still called {Owned}",
  "{?kept}{owned} can be seen in {temple}. It has been mended so often that nobody swears to it",
  "The {family} family {honour}",
  "Children in {town} are told about {owned} when they will not go to bed",
  "There are two songs about {owned}, and they do not agree",
  "{?kept}{town} and {neighbour} both say that they have {owned}",
  "{?kept}Strangers are shown {owned}, and pay for it",
  "In {neighbour} they laugh about {owned}. In {town} it is better not to",
  "Whoever tells a lie in {town} is asked about {owned}",
  "It is not polite to mention {owned} in front of the {family} family",
  "There was once a law about {owned}, and nobody has dared to take it out of the book",
  "Old people in {town} still swear by {owned}",
  "The {trades} have {owned} on their banner, and argue about which way up it goes",
  "Strangers who ask about {owned} are told to ask in {neighbour}",
  "At weddings in {town} somebody always brings up {owned}, and somebody else changes the subject",
  "There was an inn by {there} called {Owned}, until the beer became known",
  "If you ask three people in {town} about {owned}, you are given four answers",
  "There is a game about {owned} that children play by {there}, and the smallest one always loses",
  "When everybody at a table in {town} falls silent, they say that {owned} is going by",
  "Somebody in {town} is always about to write down the story of {owned}",
  "{?kept}{owned} was stolen once by somebody from {neighbour}, and brought back within the week",
  "{?kept}{owned} is lent to the sick, and has helped nobody so far",
  "{?kept}Every year another house in {town} looks after {owned}, and is glad when the year is over",
  "{?name}Strangers say the name wrong, and are not corrected",
  "{?name}In {neighbour} they say the name another way, on purpose",
  "{?name}The name was misspelt on the first map, and there are people who think that the map was right",
  "{?name}Children are told where the name comes from when they are old enough to disagree",
  "{?name}There are {few} songs with the name in them, and it does not rhyme with anything",
  "Anyone who wants to be rid of a guest in {town} brings up {owned}",
  "{owned} is what they promise you in {town} when they do not mean to pay",
  "There is a bet about {owned} that has not been settled yet",
  "The question of {owned} was put to a judge once, who asked for time, and a chair",
  "There is a knot called {owned} that only the {trades} can tie",
  "The bakers in {town} make {owned} out of dough once a year, and nobody wants the last one",
  "{?kept}Somebody from {neighbour} once offered a price for {owned}, and it is still too low",
  "The {family} family tells it another way, in which they come first",
  "Whoever asks a second time is told something else",
  "In {neighbour} they tell it the other way round",
  "The end of it is not told to strangers",
  "How it goes on depends on who is paying",
  "{?name}It is said one way at home and another way at the market",
  "{?name}{town} has been asked twice to change the name, and could not agree on another one",
  "{?name}In {neighbour} the name is also a curse, but a mild one",
  "{?name}A clerk once left out a letter, and for a year the taxes went to somebody else",
  "{?name}People who move here are asked to guess what the name means, and are told that they are right",
  "{?name}The old people put the weight on the other end of the name",
  "{?name}There is another place of that name, they say, and it is worse",
  "{?name}It is thought unlucky to paint the name on a cart",
  "{?name}Whoever is born here is given the name last, after all the others",
  "{?name}The name is the only thing in {town} that has never been repaired",
  "{?name}The {family} family still writes it with a letter that nobody else uses",
  "{?name}It is the one thing about the place on which {neighbour} has nothing to say",
];

/** Two events that became one, by the kind of the second. */
export const JOINED: Record<string, readonly string[]> = {
  fire: [
    "The same night it burned",
    "{?lost}What was left burned before morning",
    "Then somebody dropped a lamp",
    "And while everybody was looking at that, it began to burn by {spot}",
  ],
  flood: [
    "The same night the water rose",
    "{?lost}Then the water came, and finished it",
    "In the morning there was water in the streets as well",
    "It began to rain on the way home, and did not stop",
  ],
  siege: [
    "The same night there was an army at the gates",
    "In the morning there were tents all round",
    "And then there was a war",
    "When they looked up there was an army on the hill",
  ],
};

/** Beasts that cross a path, by the land: as a story brings them in, and what is left of them. */
export const BEASTS: Record<
  "dry" | "savanna" | "jungle" | "cold" | "mild",
  readonly [string, string][]
> = {
  dry: [
    ["a hare", "hare"],
    ["a grey ass", "ass"],
    ["a hawk with a snake", "hawk"],
    ["a she-goat", "goat"],
    ["a tortoise", "tortoise"],
  ],
  savanna: [
    ["a white bull", "bull"],
    ["a crane", "crane"],
    ["a lame gazelle", "gazelle"],
    ["a hawk with a snake", "hawk"],
    ["a tortoise", "tortoise"],
  ],
  jungle: [
    ["a tapir", "tapir"],
    ["a white heron", "heron"],
    ["a sow with nine young", "sow"],
    ["a snake as long as the cart", "snake"],
  ],
  cold: [
    ["an elk", "elk"],
    ["a white fox", "fox"],
    ["a raven that would not fly", "raven"],
    ["a she-bear", "bear"],
    ["a lone goose", "goose"],
  ],
  mild: [
    ["a stag", "stag"],
    ["a sow with nine young", "sow"],
    ["a grey hound that was nobody's", "hound"],
    ["a swan on foot", "swan"],
    ["a badger in daylight", "badger"],
    ["a heron", "heron"],
  ],
};

/** What is buried when an army comes: as it is told, and what it is called afterwards. */
export const HOARDS: readonly [string, string][] = [
  ["the bell", "bell"],
  ["the seed corn", "seed corn"],
  ["the silver of the temple", "silver"],
  ["the town's seal", "seal"],
  ["a chest that two men could hardly lift", "chest"],
  ["the good cups", "cups"],
];

/** What nobody of a trade does on a day of memory, in the order of `TRADES`. */
export const ACTS: readonly string[] = [
  "grinds corn",
  "scrapes a hide",
  "casts a net",
  "lights a pan",
  "strikes iron",
  "cuts a board",
  "lays a stone",
  "opens before sunrise",
  "takes money for a crossing",
  "counts sheep aloud",
  "lights an oven",
  "threads a loom",
  "turns a wheel",
  "mends a shoe",
  "taps a barrel",
  "sews a pelt",
  "dips a candle",
  "treads grapes",
  "turns a press",
  "stitches a saddle",
  "stirs a vat",
  "pounds a mortar",
  "burns a resin",
  "saws a tusk",
  "strings a necklace",
  "sets a stone",
  "beats silver",
  "hammers a blade",
  "blows a glass",
  "unwinds a cocoon",
  "boils a syrup",
  "dips a mould",
];

/** What a trade's neighbours have to bear, where it is not noise. */
export const NUISANCES: Readonly<Partial<Record<(typeof TRADES)[number], string>>> = {
  miller: "dust",
  tanner: "smell",
  fisher: "smell",
  salter: "smoke",
  mason: "dust",
  furrier: "smell",
  chandler: "smell",
  dyer: "smell",
  carver: "dust",
  glassblower: "smoke",
  confectioner: "smell",
};

/** The words of settlement names by what a story can do with them. */
export const NAME_WORDS: Record<string, string> = {
  ...sorted(
    "colour",
    "white black red green grey golden blue brown yellow pale dark silver bright",
  ),
  ...sorted("size", "high low great little deep long broad narrow"),
  ...sorted("feel", "swift still cold warm wild bitter sweet"),
  ...sorted("new", "new"),
  ...sorted("old", "old"),
  ...sorted("lost", "lost"),
  ...sorted("hidden", "hidden"),
  ...sorted("lonely", "lonely"),
  ...sorted("sacred", "sacred"),
  ...sorted("fair", "fair"),
  ...sorted("iron", "iron"),
  ...sorted("water", "stream brook river spring pool lake falls well"),
  ...sorted("crossing", "bridge ford crossing"),
  ...sorted("wood", "wood oak willow birch ash pine elm thorn"),
  ...sorted("height", "hill ridge cliff peak mountain cape stone cave"),
  ...sorted("field", "field meadow stead plain heath moor land valley dale"),
  ...sorted("dwelling", "home hearth hall hold village town fort tower gate mill market"),
  ...sorted("coast", "bay shore harbour coast island tide sea marsh fen"),
};

function sorted(group: string, words: string): Record<string, string> {
  return Object.fromEntries(words.split(" ").map((w) => [w, group]));
}

/** What stands for a name's noun in a story, where the word itself would not. */
export const NOUN_SAID: Record<string, string> = {
  home: "first house",
  stead: "first farm",
  hold: "first hall",
  village: "first street",
  town: "first street",
  market: "first street",
  coast: "shore",
  land: "ground",
  tide: "water",
};
