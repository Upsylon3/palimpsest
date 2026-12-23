import type { World } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import type { FromWorker, StageProgress, ToWorker } from "../src/worker/protocol.js";
import type { OverlayScene } from "../src/map/overlay/overlay-scene.js";
import type { WorldIndex } from "../src/worker/index-build.js";
import { GenerationCancelled, startGeneration } from "../src/worker/client.js";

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
  /** What the worker would post back; delivered to whatever handler is installed now. */
  emit(data: FromWorker): void {
    this.onmessage?.({ data });
  }
  get runId(): number {
    return this.sent[0]!.runId;
  }
}

const input = { seed: "abc", size: "tiny" } as const;
const factoryOf = (workers: FakeWorker[]) => () => {
  const w = new FakeWorker();
  workers.push(w);
  return w as unknown as Worker;
};
const stage = (i: number): StageProgress => ({ stage: "mesh", stageIndex: i, stageCount: 12 });
const fakeWorld = { generatorVersion: "x" } as unknown as World;
const fakeIndex = {} as unknown as WorldIndex;
const fakeStories = { tour: [], findings: [] };
const fakeOverlay = {} as unknown as OverlayScene;
const fakeScene = { coastlines: [], lakeShores: [], rivers: [], glyphs: [], levels: [] };

describe("startGeneration", () => {
  it("forwards progress in order and resolves with the world", async () => {
    const workers: FakeWorker[] = [];
    const seen: number[] = [];
    const handle = startGeneration(input, (e) => seen.push(e.stageIndex), factoryOf(workers));
    const w = workers[0]!;
    expect(w.sent).toEqual([{ type: "generate", runId: w.runId, input }]);
    w.emit({ type: "progress", runId: w.runId, event: stage(0) });
    w.emit({ type: "progress", runId: w.runId, event: stage(1) });
    w.emit({
      type: "done",
      runId: w.runId,
      world: fakeWorld,
      scene: fakeScene,
      overlay: fakeOverlay,
      index: fakeIndex,
      stories: fakeStories,
    });
    await expect(handle.done).resolves.toEqual({
      world: fakeWorld,
      scene: fakeScene,
      overlay: fakeOverlay,
      index: fakeIndex,
      stories: fakeStories,
    });
    expect(seen).toEqual([0, 1]);
    expect(w.terminated).toBe(1);
  });

  it("on cancel: terminates once, rejects with GenerationCancelled, ignores later messages from that run", async () => {
    const workers: FakeWorker[] = [];
    const seen: number[] = [];
    const handle = startGeneration(input, (e) => seen.push(e.stageIndex), factoryOf(workers));
    const w = workers[0]!;
    const runId = w.runId;
    handle.cancel();
    handle.cancel();
    await expect(handle.done).rejects.toBeInstanceOf(GenerationCancelled);
    expect(w.terminated).toBe(1);
    w.emit({ type: "progress", runId, event: stage(2) });
    w.emit({
      type: "done",
      runId,
      world: fakeWorld,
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
    const a = startGeneration(input, (e) => first.push(e.stageIndex), factory);
    const oldRun = workers[0]!.runId;
    a.cancel();
    await expect(a.done).rejects.toBeInstanceOf(GenerationCancelled);
    const b = startGeneration(input, (e) => second.push(e.stageIndex), factory);
    expect(workers).toHaveLength(2);
    const w2 = workers[1]!;
    expect(w2.runId).not.toBe(oldRun);
    // A late message of the old run, even if it arrived on the new worker, is dropped.
    w2.emit({ type: "progress", runId: oldRun, event: stage(5) });
    w2.emit({ type: "progress", runId: w2.runId, event: stage(1) });
    w2.emit({
      type: "done",
      runId: w2.runId,
      world: fakeWorld,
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
    const handle = startGeneration(input, () => {}, factoryOf(workers));
    const w = workers[0]!;
    w.emit({ type: "error", runId: w.runId, message: "boom" });
    await expect(handle.done).rejects.toThrow("boom");
    expect(w.terminated).toBe(1);
  });

  it("rejects readably and terminates when the worker fails to load or its message cannot be read", async () => {
    const workers: FakeWorker[] = [];
    const a = startGeneration(input, () => {}, factoryOf(workers));
    workers[0]!.onerror?.({ message: "Script error" });
    await expect(a.done).rejects.toThrow(/could not start|failed/i);
    expect(workers[0]!.terminated).toBe(1);
    const b = startGeneration(input, () => {}, factoryOf(workers));
    workers[1]!.onmessageerror?.({});
    await expect(b.done).rejects.toThrow(/could not be read|failed/i);
    expect(workers[1]!.terminated).toBe(1);
  });

  it("forwards the preview raster with a progress event", () => {
    const workers: FakeWorker[] = [];
    const got: unknown[] = [];
    startGeneration(input, (_e, preview) => got.push(preview), factoryOf(workers));
    const w = workers[0]!;
    const preview = { width: 2, height: 1, elevation: new Float32Array(2) };
    w.emit({ type: "progress", runId: w.runId, event: stage(2), preview });
    w.emit({ type: "progress", runId: w.runId, event: stage(3) });
    expect(got).toEqual([preview, undefined]);
  });
});
