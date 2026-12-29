import { GENERATOR_VERSION } from "@palimpsest/core";
import type { KeptWorld } from "../saves/kept-world.js";
import type { WorldError } from "../worker/client.js";
import type { OpenProblem, WorldSource } from "../worker/protocol.js";
import { useWorldRun, type OnWorld } from "./use-world-run.js";

/** What is being opened: a kept world, or a file, of which only the name is known. */
export type Opened = KeptWorld | { name: string; picture: null };

interface Props {
  source: WorldSource;
  what: Opened;
  onCancel: () => void;
  onWorld: OnWorld;
  /** Makes a world from the seed of a kept one instead, after that could not be opened. */
  onMakeAgain: (world: KeptWorld) => void;
}

const REASONS: Record<OpenProblem, string> = {
  gone: "It is no longer kept in this browser.",
  foreign: "It is not a Palimpsest world.",
  damaged: "Its data is damaged.",
  newer:
    "A newer version of Palimpsest made it. Reload the page to get that version, then open it again.",
  older: "An earlier version of Palimpsest kept it, in a form that this one no longer reads.",
  unreadable: "This version of Palimpsest cannot show it.",
};

/** Why a world did not open, in a sentence or two. */
const reasonOf = ({ problem }: WorldError): string =>
  problem
    ? REASONS[problem]
    : "Reload the page and try again: Palimpsest may have been updated in the meantime.";

/** A world being opened: its picture and its name, or why it cannot be. */
export function OpeningScreen({ source, what, onCancel, onWorld, onMakeAgain }: Props) {
  const failure = useWorldRun(source, onWorld);
  const kept = "id" in what ? what : null;
  return (
    <main className="opening">
      <div className="cartouche">
        <h1>Palimpsest</h1>
        <p className="lede" role="status">
          {failure === null ? `Opening ${what.name}` : ""}
        </p>
        {what.picture !== null && <img className="opening-picture" src={what.picture} alt="" />}
        {failure !== null && (
          <>
            <p className="error" role="alert">
              {what.name} could not be opened. {reasonOf(failure)}
            </p>
            {failure.problem && kept !== null && (
              <p>
                {kept.version === GENERATOR_VERSION
                  ? "Its seed makes the very same world."
                  : `Its seed makes a different world in this version (${GENERATOR_VERSION}) than in version ${kept.version}.`}
              </p>
            )}
          </>
        )}
        <div className="choices">
          {failure?.problem && kept !== null && (
            <button type="button" onClick={() => onMakeAgain(kept)}>
              Make a world from its seed
            </button>
          )}
          <button type="button" onClick={onCancel}>
            {failure === null ? "Cancel" : "Back"}
          </button>
        </div>
      </div>
    </main>
  );
}
