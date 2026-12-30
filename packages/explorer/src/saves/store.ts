import { isInTheMaking, surplus, type KeptWorld } from "./kept-world.js";
import { joinedParts, partsOf } from "./parts.js";

/**
 * The worlds kept in this browser, in IndexedDB: the entries in one store, in another each world's
 * packed record, so that the list never reads the worlds themselves, and in the third the packed
 * details of every settlement that was opened, under the world's id and its own. A record lies
 * under the id, and what is too long for one value goes on under `[id, 1]`, `[id, 2]` and so on.
 * The page and the workers use it. The site shares its origin with others, hence the name.
 */
const NAME = "palimpsest-worlds";
const STORES = ["worlds", "records", "details"] as const;

type Stores = Record<(typeof STORES)[number], IDBObjectStore>;

/** The packed details of one settlement (`encodeDetails`). */
export interface PackedDetails {
  settlement: number;
  packed: ArrayBuffer;
}

const resultOf = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The browser's storage failed"));
  });

/** Runs `work` in one transaction over all stores: either all of it is stored, or nothing. */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (stores: Stores) => Promise<T>,
): Promise<T> {
  const opening = indexedDB.open(NAME, 2);
  opening.onupgradeneeded = ({ oldVersion }) => {
    if (oldVersion < 1) {
      opening.result.createObjectStore("worlds", { keyPath: "id" });
      opening.result.createObjectStore("records");
    }
    opening.result.createObjectStore("details");
  };
  const db = await resultOf(opening);
  try {
    const t = db.transaction(STORES, mode);
    const stored = new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onabort = () => reject(t.error ?? new Error("The browser's storage failed"));
    });
    const stores = {
      worlds: t.objectStore("worlds"),
      records: t.objectStore("records"),
      details: t.objectStore("details"),
    };
    const [result] = await Promise.all([work(stores), stored]).catch((error: unknown) => {
      // The requests still waiting only say that they were aborted; the transaction says why.
      throw t.error ?? error;
    });
    return result;
  } finally {
    // Never held open, so that a later version of the app can always upgrade it.
    db.close();
  }
}

const entryOf = (stores: Stores, id: string): Promise<KeptWorld | undefined> =>
  resultOf<KeptWorld | undefined>(stores.worlds.get(id));

/** The keys `[id, number]` of a world's details and parts: an array sorts after any number. */
const ofWorld = (id: string): IDBKeyRange => IDBKeyRange.bound([id], [id, []]);

const drop = (stores: Stores, ids: string[]): void => {
  for (const id of ids) {
    stores.worlds.delete(id);
    stores.records.delete(id);
    stores.records.delete(ofWorld(id));
    stores.details.delete(ofWorld(id));
  }
};

function putRecord({ records }: Stores, id: string, packed: ArrayBuffer): void {
  records.delete(ofWorld(id));
  partsOf(packed).forEach((part, i) => records.put(part, i === 0 ? id : [id, i]));
}

async function getRecord({ records }: Stores, id: string): Promise<ArrayBuffer | null> {
  const [first, others] = await Promise.all([
    resultOf<ArrayBuffer | undefined>(records.get(id)),
    resultOf<ArrayBuffer[]>(records.getAll(ofWorld(id))),
  ]);
  return first === undefined ? null : joinedParts([first, ...others]);
}

/** Adds the details of a settlement; those it has already stay as they are. */
async function addDetails(stores: Stores, id: string, details: PackedDetails): Promise<void> {
  const key = [id, details.settlement];
  if ((await resultOf(stores.details.getKey(key))) === undefined)
    stores.details.put(details.packed, key);
}

const dropSurplus = async (stores: Stores): Promise<void> =>
  drop(stores, surplus(await resultOf<KeptWorld[]>(stores.worlds.getAll())));

/** The kept worlds, the one opened last first. */
export async function listWorlds(): Promise<KeptWorld[]> {
  const worlds = await transact("readonly", ({ worlds }) => resultOf<KeptWorld[]>(worlds.getAll()));
  return worlds.sort((a, b) => b.opened - a.opened);
}

export async function findWorld(id: string): Promise<KeptWorld | null> {
  return (await transact("readonly", (stores) => entryOf(stores, id))) ?? null;
}

/** The packed record of a kept world. */
export const readRecord = (id: string): Promise<ArrayBuffer | null> =>
  transact("readonly", (stores) => getRecord(stores, id));

/** All that is kept of a world: its packed record, and the details of the settlements opened. */
export async function readWorld(
  id: string,
): Promise<{ record: ArrayBuffer; details: PackedDetails[] } | null> {
  return transact("readonly", async (stores) => {
    const { details } = stores;
    const [record, keys, packed] = await Promise.all([
      getRecord(stores, id),
      resultOf(details.getAllKeys(ofWorld(id))),
      resultOf<ArrayBuffer[]>(details.getAll(ofWorld(id))),
    ]);
    if (record === null) return null;
    const settlements = keys as [string, number][];
    return {
      record,
      details: packed.map((p, i) => ({ settlement: settlements[i]![1], packed: p })),
    };
  });
}

/** The packed details of a settlement; null when it was never opened. */
export async function readDetails(id: string, settlement: number): Promise<ArrayBuffer | null> {
  const packed = await transact("readonly", ({ details }) =>
    resultOf<ArrayBuffer | undefined>(details.get([id, settlement])),
  );
  return packed ?? null;
}

/** Keeps the details of a settlement for as long as its world is kept. */
export const keepDetails = (id: string, details: PackedDetails): Promise<void> =>
  transact("readwrite", async (stores) => {
    if ((await entryOf(stores, id)) !== undefined) await addDetails(stores, id, details);
  });

/** Changes the entry of a kept world. False when that world is not kept. */
export async function changeWorld(id: string, change: Partial<KeptWorld>): Promise<boolean> {
  const found = await transact("readwrite", async (stores) => {
    const entry = await entryOf(stores, id);
    if (entry === undefined) return false;
    stores.worlds.put({ ...entry, ...change });
    await dropSurplus(stores);
    return true;
  });
  if (found) announce();
  return found;
}

/**
 * Keeps a world, and gives its entry: one that was saved before still is, under the same name.
 * Without room for it, the unsaved worlds make way, the one opened longest ago first. A world from
 * a file brings the details of its opened settlements.
 */
export async function keepWorld(
  world: KeptWorld,
  packed: ArrayBuffer,
  details: readonly PackedDetails[] = [],
): Promise<KeptWorld> {
  const write = (): Promise<KeptWorld> =>
    transact("readwrite", async (stores) => {
      const before = await entryOf(stores, world.id);
      const entry = before?.saved ? { ...world, name: before.name, saved: true } : world;
      putRecord(stores, world.id, packed);
      stores.worlds.put(entry);
      // Such a world may not be the one it was made of before: its settlements are drawn anew.
      if (isInTheMaking(world.version)) stores.details.delete(ofWorld(world.id));
      for (const d of details) await addDetails(stores, world.id, d);
      await dropSurplus(stores);
      return entry;
    });
  for (;;) {
    try {
      const entry = await write();
      announce();
      return entry;
    } catch (error) {
      if (!isFull(error) || !(await dropOldest())) throw error;
    }
  }
}

export async function deleteWorld(id: string): Promise<void> {
  await transact("readwrite", (stores) => Promise.resolve(drop(stores, [id])));
  announce();
}

/** Whether storing failed for want of room. */
export const isFull = (error: unknown): boolean =>
  error instanceof DOMException && error.name === "QuotaExceededError";

/** Lets go of the unsaved world opened longest ago. False when there is none. */
const dropOldest = (): Promise<boolean> =>
  transact("readwrite", async (stores) => {
    const worlds = await resultOf<KeptWorld[]>(stores.worlds.getAll());
    const [oldest] = worlds.filter((w) => !w.saved).sort((a, b) => a.opened - b.opened);
    if (oldest !== undefined) drop(stores, [oldest.id]);
    return oldest !== undefined;
  });

const canAnnounce = typeof BroadcastChannel !== "undefined";

function announce(): void {
  if (!canAnnounce) return;
  const channel = new BroadcastChannel(NAME);
  channel.postMessage("changed");
  channel.close();
}

/** Calls `listener` when a page or a worker, in this tab or another, has changed what is kept. */
export function onWorldsChange(listener: () => void): () => void {
  if (!canAnnounce) return () => {};
  try {
    const channel = new BroadcastChannel(NAME);
    channel.onmessage = listener;
    return () => channel.close();
  } catch {
    // Firefox refuses it to a site whose data it blocks. Nothing is kept then, so nothing changes.
    return () => {};
  }
}
