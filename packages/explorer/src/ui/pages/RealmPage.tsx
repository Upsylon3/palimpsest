import { houseName, type SentencePart } from "@palimpsest/core";
import { useMemo } from "react";
import { Sentence } from "../Sentence.js";
import { ArmsFigure } from "../heraldry/ArmsFigure.js";
import { PageFrame, type PageProps } from "./PageFrame.js";
import { link, relationReasons, relationsOf } from "./facts.js";
import { ReignList } from "./ReignList.js";

/**
 * The page of a realm: the arms of its ruling house, its facts at the viewed year (the ruler, the
 * law of succession, its overlord, vassals, allies, faith, wealth, innovations and landmarks among
 * them), how it stands with its neighbours, allies, overlord and vassals and why, its rulers,
 * then its history.
 */
export function RealmPage(props: PageProps) {
  const { world, entity, state, onOpen } = props;
  const h = world.society.history;
  const ruler = state.realmAlive[entity.id] === 1 ? (state.realmRuler[entity.id] ?? -1) : -1;
  const house = ruler >= 0 ? (h.characters[ruler]?.dynasty ?? -1) : -1;
  const arms = h.dynasties[house]?.arms;
  const relations = useMemo(() => relationsOf(world, state, entity.id), [world, state, entity.id]);
  const reigns = h.reigns
    .filter((r) => r.realm === entity.id)
    .sort((a, b) => a.start - b.start || a.id - b.id);
  return (
    <PageFrame
      {...props}
      eventsTitle="History"
      emblem={
        arms === undefined ? undefined : <ArmsFigure arms={arms} of={houseName(world, house)} />
      }
    >
      {relations.length > 0 && (
        <section className="page-relations">
          <h3>Relations</h3>
          <ul className="relation-list">
            {relations.map((r) => {
              const parts: SentencePart[] = [
                link(world, "realm", r.realm, state.year),
                r.ties.some((t) => t !== "neighbour")
                  ? ` (${r.ties.filter((t) => t !== "neighbour").join(", ")})`
                  : "",
                ": ",
                r.word,
                r.drivers.length > 0 ? ` (${relationReasons(r)})` : "",
              ];
              return (
                <li key={r.realm}>
                  <Sentence parts={parts} onOpen={onOpen} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {reigns.length > 0 && (
        <section className="page-reigns">
          <h3>Rulers</h3>
          <ReignList world={world} reigns={reigns} year={state.year} show="house" onOpen={onOpen} />
        </section>
      )}
    </PageFrame>
  );
}
