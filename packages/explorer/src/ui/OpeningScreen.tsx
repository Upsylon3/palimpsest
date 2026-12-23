import { GENERATOR_VERSION } from "@palimpsest/core";
import type { KeptWorld } from "../saves/kept-world.js";
import type { WorldError } from "../worker/client.js";
import type { OpenProblem, WorldSource } from "../worker/protocol.js";
import { useWorldRun, type OnWorld } from "./use-world-run.js";

interface Props {
  source: WorldSource;
  world: KeptWorld;
  onCancel: () => void;
  onWorld: OnWorld;
  /** Makes a world from the seed of this one instead, after it could not be opened. */
  onMakeAgain: () => void;
}

const REASONS: Partial<Record<OpenProblem, string>> = {
  gone: "It is no longer kept in this browser.",
  damaged: "What this browser kept of it is damaged.",
  newer: "A newer version of Palimpsest kept it. Reload the page to get that version.",
};

/** Why a world did not open, in one sentence. */
const reasonOf = (failure: WorldError): string =>
  (failure.problem && REASONS[failure.problem]) ?? `${failure.message}.`;

/** A kept world being opened: its picture and its name, or why it cannot be. */
export function OpeningScreen({ source, world, onCancel, onWorld, onMakeAgain }: Props) {
  const failure = useWorldRun(source, onWorld);
  return (
    <main className="screen opening">
      <h1>Palimpsest</h1>
      <p className="lede" role="status">
        {failure === null ? `Opening ${world.name}` : ""}
      </p>
      {world.picture !== null && <img className="world-picture" src={world.picture} alt="" />}
      {failure !== null && (
        <>
          <p className="error" role="alert">
            {world.name} could not be opened. {reasonOf(failure)}
          </p>
          {world.version !== GENERATOR_VERSION && (
            <p>
              Its seed makes a different world in this version ({GENERATOR_VERSION}) than in version{" "}
              {world.version}.
            </p>
          )}
        </>
      )}
      <div className="choices">
        {failure !== null && (
          <button type="button" onClick={onMakeAgain}>
            Make a world from its seed
          </button>
        )}
        <button type="button" onClick={onCancel}>
          {failure === null ? "Cancel" : "Back"}
        </button>
      </div>
    </main>
  );
}
