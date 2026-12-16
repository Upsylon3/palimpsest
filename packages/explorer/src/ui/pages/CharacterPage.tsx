import { displayName } from "@palimpsest/core";
import { FamilyTree } from "../FamilyTree.js";
import { childrenOf } from "../family.js";
import { PageFrame, type PageProps } from "./PageFrame.js";

/**
 * The page of a character: born, died or living at the viewed year, titles and regencies, family
 * and traits, their family tree, then their deeds.
 */
export function CharacterPage(props: PageProps) {
  const { world, entity, state, onOpen } = props;
  const h = world.society.history;
  const c = h.characters[entity.id];
  // A tree of one, with no parents or children known, is not drawn.
  const family =
    c !== undefined &&
    c.born <= state.year &&
    (c.father >= 0 || c.mother >= 0 || childrenOf(h, c.id).length > 0);
  return (
    <PageFrame {...props} eventsTitle="Deeds">
      {family && (
        <section className="page-family">
          <h3>Family</h3>
          <FamilyTree
            key={entity.id}
            world={world}
            focus={entity.id}
            year={state.year}
            label={`Family of ${displayName(world, entity, state.year)}`}
            onOpen={onOpen}
          />
        </section>
      )}
    </PageFrame>
  );
}
