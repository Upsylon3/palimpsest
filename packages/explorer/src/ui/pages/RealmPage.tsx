import { houseName } from "@palimpsest/core";
import { ArmsFigure } from "../heraldry/ArmsFigure.js";
import { PageFrame, type PageProps } from "./PageFrame.js";
import { ReignList } from "./ReignList.js";

/**
 * The page of a realm: the arms of its ruling house, its facts at the viewed year (the ruler and
 * the law of succession among them), its rulers, then its history.
 */
export function RealmPage(props: PageProps) {
  const { world, entity, state, onOpen } = props;
  const h = world.society.history;
  const ruler = state.realmAlive[entity.id] === 1 ? (state.realmRuler[entity.id] ?? -1) : -1;
  const house = ruler >= 0 ? (h.characters[ruler]?.dynasty ?? -1) : -1;
  const arms = h.dynasties[house]?.arms;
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
      {reigns.length > 0 && (
        <section className="page-reigns">
          <h3>Rulers</h3>
          <ReignList world={world} reigns={reigns} year={state.year} show="house" onOpen={onOpen} />
        </section>
      )}
    </PageFrame>
  );
}
