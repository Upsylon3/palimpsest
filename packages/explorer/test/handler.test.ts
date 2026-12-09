import { describe, expect, it } from "vitest";
import type { FromWorker } from "../src/worker/protocol.js";
import { createHandler } from "../src/worker/handler.js";

type Post = { message: FromWorker; transfer: Transferable[] };

function run(input: Parameters<ReturnType<typeof createHandler>>[0]["input"]): Post[] {
  const posts: Post[] = [];
  const handle = createHandler((message, transfer) => posts.push({ message, transfer }));
  handle({ type: "generate", runId: 7, input });
  return posts;
}

describe("worker message handler", () => {
  it("posts progress without the pipeline's arrays and lists transferables only on done", () => {
    const posts = run({ seed: "handler", size: "tiny" });
    const done = posts.filter((p) => p.message.type === "done");
    const progress = posts.filter((p) => p.message.type === "progress");
    expect(done).toHaveLength(1);
    // One closing event per core stage, plus a year report every 10 years of the history.
    const closing = progress.filter((p) => p.message.type === "progress" && !p.message.event.year);
    expect(closing).toHaveLength(12);
    const years = progress.filter((p) => p.message.type === "progress" && p.message.event.year);
    expect(years.map((p) => (p.message.type === "progress" ? p.message.event.year : 0))).toEqual(
      Array.from({ length: 40 }, (_, i) => (i + 1) * 10),
    );
    expect(posts.every((p) => p.message.runId === 7)).toBe(true);
    expect(posts[posts.length - 1]).toBe(done[0]);

    const previews = progress.filter((p) => p.message.type === "progress" && p.message.preview);
    expect(previews).toHaveLength(2);
    for (const p of progress) {
      // Only a preview raster, a fresh array, may be transferred before the end.
      if (p.message.type !== "progress" || !p.message.preview) {
        expect(p.transfer).toEqual([]);
      } else {
        expect(p.transfer).toEqual([p.message.preview.elevation.buffer]);
      }
      if (p.message.type === "progress") {
        const keys = Object.keys(p.message.event).sort();
        expect(keys).toEqual(
          p.message.event.year === undefined
            ? ["stage", "stageCount", "stageIndex"]
            : ["stage", "stageCount", "stageIndex", "ticker", "year", "years"],
        );
      }
    }

    const last = done[0]!;
    if (last.message.type !== "done") throw new Error("unreachable");
    const geo = last.message.world.geography;
    expect(last.message.scene.rivers.length).toBe(
      last.message.world.geography.hydrology.rivers.length,
    );
    expect(last.transfer).toContain(geo.elevation.buffer);
    expect(last.transfer).toContain(geo.mesh.x.buffer);
    expect(new Set(last.transfer).size).toBe(last.transfer.length);
  });

  it("reports a year at least every 10 years, with ticker lines in the busy decades", () => {
    const posts = run({ seed: "handler", size: "tiny" });
    const reports = posts.flatMap((p) =>
      p.message.type === "progress" && p.message.event.year !== undefined ? [p.message.event] : [],
    );
    const years = reports.map((e) => e.year!);
    expect(years[0]).toBeLessThanOrEqual(10);
    for (let i = 1; i < years.length; i++)
      expect(years[i]! - years[i - 1]!).toBeLessThanOrEqual(10);
    expect(years[years.length - 1]).toBe(400);
    expect(reports.every((e) => e.years === 400)).toBe(true);
    const lines = reports.flatMap((e) => e.ticker ?? []);
    expect(lines.length).toBeGreaterThan(0);
    for (const e of reports) {
      expect(e.ticker).toBeDefined();
      expect(e.ticker!.length).toBeLessThanOrEqual(3);
    }
    for (const line of lines) expect(line).toMatch(/^[A-Z].*\.$/);
  });

  it("transfers every typed array of the society and the index exactly once", () => {
    const posts = run({ seed: "handler", size: "tiny" });
    const done = posts[posts.length - 1]!;
    if (done.message.type !== "done") throw new Error("unreachable");
    const { world, index, overlay } = done.message;
    const arrays: ArrayBufferView[] = [];
    const walk = (value: unknown): void => {
      if (typeof value !== "object" || value === null) return;
      if (ArrayBuffer.isView(value)) arrays.push(value);
      else for (const v of Object.values(value)) walk(v);
    };
    walk(world.society);
    walk(index);
    walk(overlay);
    // The snapshots alone hold 11 arrays each; the index holds two per kind of event row, and the
    // overlay one array per border chain and four more.
    expect(arrays.length).toBeGreaterThan(40 + overlay.chains.length);
    for (const a of arrays) expect(done.transfer).toContain(a.buffer);
    expect(new Set(done.transfer).size).toBe(done.transfer.length);
    expect(index.names.text).toHaveLength(world.society.names.length);
  });

  it("posts an error message when the input is unusable", () => {
    const posts = run({ seed: "   ", size: "tiny" });
    expect(posts).toHaveLength(1);
    expect(posts[0]!.message.type).toBe("error");
    expect(posts[0]!.transfer).toEqual([]);
  });
});
