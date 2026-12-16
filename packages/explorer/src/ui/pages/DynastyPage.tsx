import { houseName } from "@palimpsest/core";
import { FamilyTree } from "../FamilyTree.js";
import { ArmsFigure } from "../heraldry/ArmsFigure.js";
import { PageFrame, type PageProps } from "./PageFrame.js";
import { ReignList } from "./ReignList.js";

/**
 * The page of a house: its arms and blazon, founder, seat and branches, the rulers it gave every
 * realm, and its family tree around the member reigning at the viewed year (or its founder).
 */
export function DynastyPage(props: PageProps) {
  const { world, entity, state, onOpen } = props;
  const h = world.society.history;
  const d = h.dynasties[entity.id];
  const year = state.year;
  if (d === undefined || d.founded > year) return <PageFrame {...props} eventsTitle="History" />;
  const reigns = h.reigns
    .filter((r) => r.dynasty === entity.id)
    .sort((a, b) => a.start - b.start || a.id - b.id);
  const reigning = reigns.filter((r) => r.start <= year && (r.end < 0 || r.end > year)).at(-1);
  const focus = reigning?.ruler ?? d.founder;
  return (
    <PageFrame {...props} eventsTitle="History" emblem={<ArmsFigure arms={d.arms} />}>
      {reigns.length > 0 && (
        <section className="page-reigns">
          <h3>Rulers</h3>
          <ReignList world={world} reigns={reigns} year={year} show="title" onOpen={onOpen} />
        </section>
      )}
      <section className="page-family">
        <h3>Family tree</h3>
        <FamilyTree
          key={`${entity.id}-${focus}`}
          world={world}
          focus={focus}
          house={entity.id}
          openAll
          year={year}
          label={`Family tree of ${houseName(world, entity.id)}`}
          onOpen={onOpen}
        />
      </section>
    </PageFrame>
  );
}
