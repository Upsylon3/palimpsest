# Rulers, treasures and what faiths ask

Design for version 1.5.0, 26 December 2026.

## 1. The problem

Since 1.3 a world trades 28 goods. Other parts of it are still told as if one word were enough for them. The figures are those of 40 standard worlds ([CALIBRATION.md](../CALIBRATION.md)).

- **Rulers only ever die.** Of the reigns that are over, four in five end with "the ruler died", nine in ten where the realm lived on. Rulers do lead armies, and nothing ever happens to them.
- **Nothing is handed down but land.** Towns are sacked, brides are given away, and no object has a history.
- **Faiths ask nothing.** A faith is a name and two or three things it holds sacred. When it splits, the record says how far away the holy city was, not what the quarrel was about.
- **Wars are about land.** The hills where the gems lie, or the shore where the spices grow, are no reason for one.
- **The same twelve kinds of buildings** stand in every world.

## 2. Goals

Whoever opens three worlds finds a different thing worth telling in each: a crown that seven houses fought for, a faith that pulled up its vineyards, a war for spices. The figures to reach are in CALIBRATION.md, "Rulers, treasures and faiths, for 1.5.0".

Not wanted: a list of curses and magic swords, anything a chronicler of the time could not have told, rules that need explaining.

## 3. How reigns end

Every reign says how it ended (`Reign.out`):

| `out`        | What happened                                                                                      | From            |
| ------------ | -------------------------------------------------------------------------------------------------- | --------------- |
| `died`       | The ruler died of age or illness                                                                   | today           |
| `plague`     | One of the plagues that also took the people of the capital                                        | today, now told |
| `accident`   | A fall, a hunt, a river, thin ice, a feast: a share of the early deaths, by the land and the ruler | new             |
| `murder`     | By the one who took the throne, or by nobody ever found                                            | new             |
| `abdication` | Laid down the crown, and lives on: in a monastery where one stands in the realm                    | new             |
| `battle`     | Fell leading an army                                                                               | new             |
| `sea`        | Drowned on the way to a war across the sea                                                         | new             |
| `captivity`  | Died a prisoner                                                                                    | new             |
| `deposed`    | Lost the throne to a usurper, and lives on                                                         | today           |
| `term`       | The nine years of the head of a league were over                                                   | today           |
| `office`     | Made way for a head chosen by cities or priests                                                    | today           |
| `union`      | The crown was joined to another                                                                    | today           |
| `fall`       | The realm fell                                                                                     | today           |
| `unknown`    | A world made before 1.5.0 did not record it                                                        |                 |

Rules:

- A ruler who is killed leaves the queue of natural deaths and is followed in the same year. Nobody acts in the name of the dead.
- An accident is a natural death told otherwise, so reigns stay as long as they were. Murder and battle add deaths.
- Murder by a kinsman, a regent or a general replaces a part of the usurpations: the ruler does not live on.
- Whoever lays down the crown is never chosen again, marries no more and has no more children. Only one with a grown heir does it.
- **Captivity.** A captive keeps the throne and a grown regent governs. It ends by ransom, by a province given for freedom, by death, by the peace, or when a realm falls, is joined to another or gets a new ruler; one function ends it, and every way out calls it. It never lasts longer than eight years.
- Heads of leagues and temple states have no house: the council or the priests choose another at once when theirs is taken.

## 4. Treasures

A crown, a sword, a great gem, the staff of a prophet, the finest robe or vase of a town. Each has a name of its own, a year and a place it comes from, and lies somewhere: the record keeps **where** it lies and how it came there, and who owned that place in a year follows from the map. So a town that changes hands takes its treasure along without a word, and a treasure stays behind in a capital that is lost. A sack carries it off, a bride brings it, a ransom buys a king with it, a pious ruler gives it to a house of worship, a greedy or beaten one sells it, thieves take it, a fire buries it, and a century later somebody finds it. Its page lists everybody who had it, and the map draws its way.

## 5. What rulers build

Statues (pulled down by a conqueror, or by a faith without images), arenas, observatories, inns on the great roads; dikes against the sea; aqueducts that let a city hold more people; canals that join two waters and make the way cheaper. Which kind a realm builds is weighed, not drawn evenly, so that schools, walls and temples do not become rare.

## 6. What faiths ask

Every faith of a prophet or a schism asks two or three of these: no wine, no meat, incense, the dead burned, laid out for the birds or put under mounds, no images, that everybody learns to read, a journey to the holy city. A folk faith has a way with the dead, and sometimes one custom more, that suit the cradle of its people: most schisms leave a folk faith, and there would be nothing to quarrel about if it asked nothing. A schism is a quarrel about exactly one of them; a council of a great faith may change one. What is asked changes what the court and the people want, how the graves lie, what is built and broken, and who comes to the holy city. A faith that forbids meat stops where people live from herds.

One function says what a court wants, with a factor of exactly 1 for a faith that asks nothing, as in worlds from before 1.5.0.

## 7. Wars for goods

A realm that lacks what its court wants, and that nobody brings it, may go to war for the land that gives it or the town that makes it. Such a war takes the place of a plain conquest, has the name of the good and its place, and is not settled by an oath. A court whose faith forbids wine does not fight for wine.

## 8. Limits kept

- Worlds that were kept or saved open as they are. They say nothing of what was not recorded.
- Names have three syllables or fewer, sometimes four.
- Every event has a cause, and each cause is in the record.

## 9. Left out, and why

- Rulers travel nowhere in this world but to war, so nobody drowns on any other voyage.
- No treasury is ever empty, so "a poor ruler sells it" is a beaten or a greedy one.

## 10. Where version 1.5.0 stands

Measured over the 40 standard worlds of [CALIBRATION.md](../CALIBRATION.md#two-more-habits-and-the-finished-150).

- **Reigns.** In the middle world 27 % of the reigns that could go on did not end with a natural death: deposed, murdered, killed in an accident or in battle, laid down. It is 17 % in the calmest and 40 % in the wildest. The median reign is 15 years, 11.5 % begin as a child's and 7.4 % with a usurpation.
- **Captives.** Every captivity has an end, and nobody rules, leads an army, marries or inherits from a prison. An invariant checks it in the 32 worlds of the sweep test.
- **Treasures.** 33 in the middle world, 10 to 68 over all. The middle one had three owners; in another 40 worlds one went through 22 hands.
- **Faiths.** Every schism is about one thing that is asked, and changes just that one.
- **Wars for goods** are 4 % of the wars, in 39 of the 40 worlds.
- **Sameness.** Two worlds share 0.822 of the mix of events over 100 worlds, less than in 1.3.0 (0.827). The hope of less than 0.8 was not reached.
- **Old worlds.** One saved in any format since 0.3.0 opens, and tells nothing new about itself.
