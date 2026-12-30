import {
  encodeWorld,
  generateWorld,
  joinWorldFile,
  withLists,
  worldDigest,
  type World,
} from "@palimpsest/core";
import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import type { KeptWorld } from "../src/saves/kept-world.js";
import type { FromWorker, MadeFlat, MadeWorld, WorldSource } from "../src/worker/protocol.js";
import { createHandler, type WorldStore } from "../src/worker/handler.js";

type Post = { message: FromWorker; transfers: number };

/** The browser's store of kept worlds, in memory. */
function memoryStore(): WorldStore & { clear(): void } {
  const worlds = new Map<string, KeptWorld>();
  const records = new Map<string, ArrayBuffer>();
  return {
    findWorld: async (id) => worlds.get(id) ?? null,
    readRecord: async (id) => records.get(id) ?? null,
    changeWorld: async (id, change) => {
      const world = worlds.get(id);
      if (world) worlds.set(id, { ...world, ...change });
      return world !== undefined;
    },
    keepWorld: async (world, packed) => {
      worlds.set(world.id, world);
      records.set(world.id, packed);
      return world;
    },
    clear: () => {
      worlds.clear();
      records.clear();
    },
  };
}

async function run(source: WorldSource, store: WorldStore = memoryStore()): Promise<Post[]> {
  const posts: Post[] = [];
  // As the browser does it: what is transferred is gone here once it is posted.
  const post = (message: FromWorker, transfer: Transferable[]): void => {
    posts.push({ message: structuredClone(message, { transfer }), transfers: transfer.length });
  };
  const handle = createHandler(post, store);
  await handle({ runId: 7, source });
  return posts;
}

const tiny: Extract<WorldSource, { from: "seed" }> = {
  from: "seed",
  input: { seed: "handler", size: "tiny" },
};

/** The world among what was posted. */
function madeIn(posts: Post[]): MadeWorld {
  for (const { message } of posts) if (message.type === "done") return message.made;
  throw new Error("no world was posted");
}

function flatIn(posts: Post[]): MadeFlat {
  const made = madeIn(posts);
  if (made.shape !== "flat") throw new Error("a planet was posted");
  return made;
}

/** Of a world as the page gets it. */
const digestOf = (world: World): string => worldDigest(withLists(world));

describe("worker message handler", () => {
  it("posts progress without the pipeline's arrays, then the world, and says it is kept", async () => {
    const posts = await run(tiny);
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
    expect(posts.slice(-2).map((p) => p.message.type)).toEqual(["done", "kept"]);

    for (const p of progress) {
      // Nobody asked for the show.
      expect(p.transfers).toBe(0);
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
    const { world, scene, index } = flatIn(posts);
    expect(scene.waters.rivers.length).toBe(world.geography.hydrology.rivers.length);
    expect(index.names.text).toHaveLength(world.society.names.length);
    // The page gets the world itself, not a copy: thousands of arrays.
    expect(last.transfers).toBeGreaterThan(1000);
  });

  it("shows the world on its way when asked to, and makes the very same one", async () => {
    const posts = await run({ ...tiny, level: 2 });
    const parts = posts.flatMap(({ message }) =>
      message.type === "progress" ? (message.show ?? []) : [],
    );
    expect(parts.slice(0, 7).map((part) => part.kind)).toEqual(
      ["heights", "heights", "lines", "borders", "names", "year", "year"], // prettier-ignore
    );
    const last = parts.at(-1)!;
    if (last.kind !== "year") throw new Error("unreachable");
    const { world, scene, overlay } = flatIn(posts);
    const { snapshots } = world.society.history;
    expect(last.state.year).toBe(400);
    expect([...last.state.owner]).toEqual([...snapshots.at(-1)!.provinceOwner]);

    // What was made on the way for the show serves the finished map as well.
    const unseen = flatIn(await run(tiny));
    expect(digestOf(world)).toBe(digestOf(unseen.world));
    expect(scene).toEqual(unseen.scene);
    expect(overlay).toEqual(unseen.overlay);
  });

  it("hands over a planet with its globe, its sheets and its colours", async () => {
    const input = { seed: "p0", size: "tiny-planet", historyYears: 100 } as const;
    const posts = await run({ from: "seed", input });
    const made = madeIn(posts);
    if (made.shape !== "planet") throw new Error("a flat world was posted");
    const { world, faces, atlas, tints, index } = made;
    const { realms } = world.society.history;
    expect(faces.levels[0]!.size).toBeGreaterThanOrEqual(512);
    expect(new Set(atlas.sheetOf).size).toBeGreaterThan(1);
    expect(tints.realms).toHaveLength(realms.length);
    expect(index.names.text).toHaveLength(world.society.names.length);
    expect(digestOf(world)).toBe(worldDigest(generateWorld(input)));
  });

  it("reports a year at least every 10 years, with ticker lines in the busy decades", async () => {
    const posts = await run(tiny);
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

  it("opens the world it kept as it was, and says so when it is gone", async () => {
    const store = memoryStore();
    const posts = await run(tiny, store);
    const kept = posts.at(-1)!.message;
    if (kept.type !== "kept") throw new Error("unreachable");
    expect(kept).not.toHaveProperty("problem");
    const source: WorldSource = { from: "kept", id: kept.world.id };
    const again = await run(source, store);
    const still = again.at(-1)!.message;
    if (still.type !== "kept") throw new Error("unreachable");
    expect(digestOf(madeIn(again).world)).toBe(digestOf(madeIn(posts).world));
    expect(still.world.name).toBe(kept.world.name);

    store.clear();
    const gone = (await run(source, store)).map((p) => p.message);
    expect(gone).toEqual([expect.objectContaining({ type: "error", problem: "gone" })]);
  });

  it("keeps a world from a file as it stands there, under the name in the file", async () => {
    const store = memoryStore();
    const world = generateWorld({ seed: "file", size: "tiny", historyYears: 100 });
    // Larger than what the worker would make of it.
    const packed = gzipSync(encodeWorld(world), { level: 1 });
    const file = new Blob([joinWorldFile("Elsewhere", packed)]);
    const kept = (await run({ from: "file", file }, store)).at(-1)!.message;
    if (kept.type !== "kept") throw new Error("unreachable");
    expect(kept.world.name).toBe("Elsewhere");
    expect((await store.readRecord(kept.world.id))?.byteLength).toBe(packed.length);
  });

  it("shows a world that it cannot pack, and does not keep it", async () => {
    const store = memoryStore();
    const keep = vi.spyOn(store, "keepWorld");
    vi.stubGlobal("CompressionStream", undefined);
    const posts = await run(tiny, store).finally(() => vi.unstubAllGlobals());
    expect(posts.slice(-2).map((p) => p.message.type)).toEqual(["done", "kept"]);
    expect(posts.at(-1)!.message).toMatchObject({ problem: "full" });
    expect(keep).not.toHaveBeenCalled();
  });

  it.each([
    ["QuotaExceededError", "full"],
    ["SecurityError", "refused"],
  ])("says why a world is not kept: %s", async (name, problem) => {
    const store = memoryStore();
    store.keepWorld = () => Promise.reject(new DOMException("no", name));
    const posts = await run(tiny, store);
    expect(posts.slice(-2).map((p) => p.message.type)).toEqual(["done", "kept"]);
    expect(posts.at(-1)!.message).toMatchObject({ problem });
  });

  it("posts an error message when the input is unusable", async () => {
    const posts = await run({ from: "seed", input: { seed: "   ", size: "tiny" } });
    expect(posts).toHaveLength(1);
    expect(posts[0]!.message.type).toBe("error");
    expect(posts[0]!.transfers).toBe(0);
  });
});
