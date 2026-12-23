import type { SentencePart, World } from "@palimpsest/core";
import { useId, useMemo } from "react";
import { Sentence } from "../Sentence.js";
import { link } from "./facts/index.js";
import { PageFrame, type PageProps } from "./PageFrame.js";
import { RealmRankings } from "./RealmRankings.js";
import { StoryList } from "./StoryList.js";
import { rankRows, worldSummary, type WorldSummary } from "./summary.js";
import { grouped, plural } from "../text.js";

/** How many faiths the summary names; the rest are counted. */
const FAITHS_SHOWN = 5;

/** Links one per line, each with its figure, or `none`. */
function lines(
  world: World,
  year: number,
  kind: "realm" | "religion" | "war" | "epidemic",
  items: ReadonlyArray<{ id: number; figure?: string }>,
  none: string,
): SentencePart[] {
  if (items.length === 0) return [none];
  const out: SentencePart[] = [];
  items.forEach(({ id, figure }, i) => {
    if (i > 0) out.push("\n");
    out.push(link(world, kind, id, year));
    if (figure !== undefined) out.push(` (${figure})`);
  });
  return out;
}

/** The world in the viewed year: its largest realms, faiths, wars, epidemics and counts. */
function Summary({
  world,
  year,
  summary,
  rows,
}: {
  world: World;
  year: number;
  summary: WorldSummary;
  rows: ReturnType<typeof rankRows>;
}) {
  const id = useId();
  const of = new Map(rows.map((r) => [r.realm, r]));
  const { faiths, counts } = summary;
  const shownFaiths = faiths.slice(0, FAITHS_SHOWN);
  const facts: Array<{ label: string; value: SentencePart[] }> = [
    {
      label: "Largest realms",
      value: lines(
        world,
        year,
        "realm",
        summary.byLand.map((r) => ({
          id: r,
          figure: plural(of.get(r)!.land, "province", "provinces"),
        })),
        "No realms yet",
      ),
    },
    {
      label: "Most people",
      value: lines(
        world,
        year,
        "realm",
        summary.byPeople.map((r) => ({ id: r, figure: grouped.format(of.get(r)!.people) })),
        "No realms yet",
      ),
    },
    {
      label: "Faiths",
      value: [
        ...lines(
          world,
          year,
          "religion",
          shownFaiths.map((f) => ({
            id: f.id,
            figure: plural(f.followers, "follower", "followers"),
          })),
          "No faith yet",
        ),
        ...(faiths.length > shownFaiths.length
          ? [`\nand ${faiths.length - shownFaiths.length} more`]
          : []),
      ],
    },
    {
      label: "Wars",
      value: lines(
        world,
        year,
        "war",
        summary.wars.map((w) => ({ id: w })),
        "No wars under way",
      ),
    },
    {
      label: "Epidemics",
      value: lines(
        world,
        year,
        "epidemic",
        summary.epidemics.map((e) => ({ id: e })),
        "No epidemic",
      ),
    },
    {
      label: "In all",
      value: [
        `${plural(counts.realms, "realm", "realms")}, ${plural(counts.peoples, "people", "peoples")}, ${plural(counts.faiths, "faith", "faiths")}`,
      ],
    },
  ];
  return (
    <section className="page-summary" aria-labelledby={id}>
      <h3 id={id}>The world in Year {year}</h3>
      <dl className="page-facts">
        {facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>
              <Sentence parts={f.value} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * The page of the whole world: its stories, peoples, realms, the largest settlements, the world in
 * the viewed year with every living realm ranked, and the notable events.
 */
export function WorldPage(props: PageProps) {
  const { world, stories, state, onStory } = props;
  const summary = useMemo(() => worldSummary(world, state), [world, state]);
  const rows = useMemo(() => rankRows(world, state), [world, state]);
  return (
    <PageFrame
      {...props}
      eventsTitle="Notable events"
      above={<StoryList world={world} stories={stories} year={state.year} onStory={onStory} />}
    >
      <Summary world={world} year={state.year} summary={summary} rows={rows} />
      {rows.length > 0 && (
        <section className="page-rankings">
          <h3>Realms ranked</h3>
          <RealmRankings world={world} year={state.year} rows={rows} />
        </section>
      )}
    </PageFrame>
  );
}
