import type { ShowPart } from "../src/worker/show-parts.js";
import { generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import type { FromWorker, StageProgress, ToWorker } from "../src/worker/protocol.js";
import type { OverlayScene } from "../src/map/overlay/overlay-scene.js";
import type { WorldIndex } from "../src/worker/index-build.js";
import type { KeptWorld } from "../src/saves/kept-world.js";
import { GenerationCancelled, startWorld } from "../src/worker/client.js";

class FakeWorker {
  sent: ToWorker[] = [];
  terminated = 0;
  onmessage: ((e: { data: FromWorker }) => void) | null = null;
  onerror: ((e: { message?: string }) => void) | null = null;
  onmessageerror: ((e: unknown) => void) | null = null;
  postMessage(message: ToWorker): void {
    this.sent.push(message);
  }
  terminate(): void {
    this.terminated++;
  }
  /** What the worker posts back: the handler that is installed now gets a copy, as in a browser. */
  emit(data: FromWorker): void {
    this.onmessage?.({ data: structuredClone(data) });
  }
  get runId(): number {
    return this.sent[0]!.runId;
  }
}

const source = { from: "seed", input: { seed: "abc", size: "tiny" } } as const;
const factoryOf = (workers: FakeWorker[]) => () => {
  const w = new FakeWorker();
  workers.push(w);
  return w as unknown as Worker;
};
const stage = (i: number): StageProgress => ({ stage: "mesh", stageIndex: i, stageCount: 12 });
const world = generateWorld({ seed: "abc", size: "tiny", historyYears: 100 });
const fakeIndex = {} as unknown as WorldIndex;
const fakeStories = { tour: [], findings: [] };
const fakeOverlay = {} as unknown as OverlayScene;
const fakeScene = {
  waters: { coastlines: [], lakeShores: [], rivers: [], fullest: 1 },
  glyphs: {
    kind: new Uint8Array(0),
    x: new Float64Array(0),
    y: new Float64Array(0),
    size: new Float64Array(0),
    rank: new Float64Array(0),
    level: new Uint8Array(0),
  },
  levels: [],
  heights: { width: 0, height: 0, step: 1, metres: new Float32Array(0) },
  climate: { width: 0, height: 0, step: 1, rgba: new Uint8ClampedArray(0) },
};

describe("startWorld", () => {
  it("forwards progress in order, resolves with the world and ends the worker once it is stored", async () => {
    const workers: FakeWorker[] = [];
    const seen: number[] = [];
    const handle = startWorld(source, (e) => seen.push(e.stageIndex), factoryOf(workers));
    const w = workers[0]!;
    expect(w.sent).toEqual([{ runId: w.runId, source }]);
    w.emit({ type: "progress", runId: w.runId, event: stage(0) });
    w.emit({ type: "progress", runId: w.runId, event: stage(1) });
    w.emit({
      type: "done",
      runId: w.runId,
      world,
      scene: fakeScene,
      overlay: fakeOverlay,
      index: fakeIndex,
      stories: fakeStories,
    });
    const made = await handle.done;
    expect(made).toEqual({
      world,
      scene: fakeScene,
      overlay: fakeOverlay,
      index: fakeIndex,
      stories: fakeStories,
    });
    expect(seen).toEqual([0, 1]);
    expect(made.world.society.history.events.get(0)).toEqual(world.society.history.events.get(0));
    // The reader may leave the map at once: the world is stored all the same.
    handle.cancel();
    expect(w.terminated).toBe(0);
    const entry = { id: "x" } as KeptWorld;
    w.emit({ type: "kept", runId: w.runId, world: entry });
    await expect(handle.kept).resolves.toEqual(entry);
    expect(w.terminated).toBe(1);
  });

  it("on cancel: terminates once, rejects with GenerationCancelled, ignores later messages from that run", async () => {
    const workers: FakeWorker[] = [];
    const seen: number[] = [];
    const handle = startWorld(source, (e) => seen.push(e.stageIndex), factoryOf(workers));
    const w = workers[0]!;
    const runId = w.runId;
    handle.cancel();
    handle.cancel();
    await expect(handle.done).rejects.toBeInstanceOf(GenerationCancelled);
    await expect(handle.kept).resolves.toBeNull();
    expect(w.terminated).toBe(1);
    w.emit({ type: "progress", runId, event: stage(2) });
    w.emit({
      type: "done",
      runId,
      world,
      scene: fakeScene,
      overlay: fakeOverlay,
      index: fakeIndex,
      stories: fakeStories,
    });
    expect(seen).toEqual([]);
  });

  it("uses a new worker for a run started right after a cancel; the old run's messages never reach the new handler", async () => {
    const workers: FakeWorker[] = [];
    const factory = factoryOf(workers);
    const first: number[] = [];
    const second: number[] = [];
    const a = startWorld(source, (e) => first.push(e.stageIndex), factory);
    const oldRun = workers[0]!.runId;
    a.cancel();
    await expect(a.done).rejects.toBeInstanceOf(GenerationCancelled);
    const b = startWorld(source, (e) => second.push(e.stageIndex), factory);
    expect(workers).toHaveLength(2);
    const w2 = workers[1]!;
    expect(w2.runId).not.toBe(oldRun);
    // A late message of the old run, even if it arrived on the new worker, is dropped.
    w2.emit({ type: "progress", runId: oldRun, event: stage(5) });
    w2.emit({ type: "progress", runId: w2.runId, event: stage(1) });
    w2.emit({
      type: "done",
      runId: w2.runId,
      world,
      scene: fakeScene,
      overlay: fakeOverlay,
      index: fakeIndex,
      stories: fakeStories,
    });
    await expect(b.done).resolves.toBeDefined();
    expect(first).toEqual([]);
    expect(second).toEqual([1]);
  });

  it("rejects with the worker's error message", async () => {
    const workers: FakeWorker[] = [];
    const handle = startWorld(source, () => {}, factoryOf(workers));
    const w = workers[0]!;
    w.emit({ type: "error", runId: w.runId, message: "boom" });
    await expect(handle.done).rejects.toThrow("boom");
    expect(w.terminated).toBe(1);
  });

  it("rejects readably and terminates when the worker fails to load or its message cannot be read", async () => {
    const workers: FakeWorker[] = [];
    const a = startWorld(source, () => {}, factoryOf(workers));
    workers[0]!.onerror?.({ message: "Script error" });
    await expect(a.done).rejects.toThrow(/could not start|failed/i);
    expect(workers[0]!.terminated).toBe(1);
    const b = startWorld(source, () => {}, factoryOf(workers));
    workers[1]!.onmessageerror?.({});
    await expect(b.done).rejects.toThrow(/could not be read|failed/i);
    expect(workers[1]!.terminated).toBe(1);
  });

  it("forwards what there is to show with a progress event", () => {
    const workers: FakeWorker[] = [];
    const got: unknown[] = [];
    startWorld(source, (_e, show) => got.push(show), factoryOf(workers));
    const w = workers[0]!;
    const show: ShowPart[] = [{ kind: "names", names: [] }];
    w.emit({ type: "progress", runId: w.runId, event: stage(2), show });
    w.emit({ type: "progress", runId: w.runId, event: stage(3) });
    expect(got).toEqual([show, undefined]);
  });
});
