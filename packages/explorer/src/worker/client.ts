import { withLists } from "@palimpsest/core";
import type { KeptWorld } from "../saves/kept-world.js";
import type {
  FromWorker,
  MadeWorld,
  OpenProblem,
  StageProgress,
  StoreProblem,
  ToWorker,
  WorldSource,
} from "./protocol.js";
import type { ShowPart } from "./show-parts.js";

export class GenerationCancelled extends Error {
  constructor() {
    super("Generation cancelled");
    this.name = "GenerationCancelled";
  }
}

/** The worker could not make or open the world; `problem` says why when the world is to blame. */
export class WorldError extends Error {
  constructor(
    message: string,
    readonly problem?: OpenProblem,
  ) {
    super(message);
    this.name = "WorldError";
  }
}

/** A world's entry among the kept worlds; with a `problem` when it could not join them. */
export interface Kept {
  world: KeptWorld;
  problem?: StoreProblem;
}

export interface WorldRun {
  /** Stops the run and rejects `done`. Once the world is there it does nothing. */
  cancel(): void;
  done: Promise<MadeWorld>;
  /**
   * The world's entry, once the worker has stored it or found that it cannot; null when the run
   * ended before that. Never rejects.
   */
  kept: Promise<Kept | null>;
}

const defaultWorkerFactory = (): Worker =>
  new Worker(new URL("./world.worker.ts", import.meta.url), { type: "module" });

let nextRunId = 1;

const readable = <M extends MadeWorld>(made: M): M => ({ ...made, world: withLists(made.world) });

/**
 * Makes or opens a world in a fresh worker, which goes on after `done` to store it and is then
 * ended. Messages from a finished or cancelled run are ignored.
 */
export function startWorld(
  source: WorldSource,
  onProgress: (e: StageProgress, show?: ShowPart[]) => void,
  workerFactory: () => Worker = defaultWorkerFactory,
): WorldRun {
  const runId = nextRunId++;
  let worker: Worker | null = null;
  let isDone = false;
  let resolveDone!: (made: MadeWorld) => void;
  let rejectDone!: (reason: Error) => void;
  const done = new Promise<MadeWorld>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  let resolveKept!: (kept: Kept | null) => void;
  const kept = new Promise<Kept | null>((resolve) => {
    resolveKept = resolve;
  });

  const end = (kept: Kept | null): void => {
    const w = worker;
    worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.onmessageerror = null;
      w.terminate();
    }
    resolveKept(kept);
  };
  const fail = (error: Error): void => {
    end(null);
    if (!isDone) rejectDone(error);
    isDone = true;
  };

  try {
    const w = workerFactory();
    worker = w;
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const message = e.data;
      if (message.runId !== runId) return;
      if (message.type === "progress") {
        onProgress(message.event, message.show);
      } else if (message.type === "done") {
        isDone = true;
        resolveDone(readable(message.made));
      } else if (message.type === "kept") {
        const { world, problem } = message;
        end(problem === undefined ? { world } : { world, problem });
      } else {
        fail(new WorldError(message.message, message.problem));
      }
    };
    w.onerror = (e: ErrorEvent) => {
      const detail = e.message ? `: ${e.message}` : "";
      // An error event comes both from a worker that fails to load and from one that throws later.
      fail(new WorldError(`The generator failed${detail}`));
    };
    w.onmessageerror = () => {
      fail(new WorldError("A message from the generator could not be read"));
    };
    w.postMessage({ runId, source } satisfies ToWorker);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    fail(new WorldError(`The generator could not start: ${text}`));
  }

  return {
    cancel: () => {
      if (!isDone) fail(new GenerationCancelled());
    },
    done,
    kept,
  };
}
