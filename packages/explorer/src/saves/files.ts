import { joinWorldFile, readWorldFileHead } from "@palimpsest/core";
import type { KeptWorld } from "./kept-world.js";
import { readWorld } from "./store.js";

/** Long enough for the first line of any world file: a name and some 14 bytes for each settlement. */
const HEAD_BYTES = 1 << 17;

/** How long a browser may take to read a download it was given, ms. */
const READ_LIMIT = 60_000;

/** Gives the reader a kept world as a file, with the settlements that were opened. */
export async function downloadWorld({ id, name }: KeptWorld): Promise<void> {
  const kept = await readWorld(id);
  if (kept === null) throw new Error("The world is no longer kept in this browser");
  const details = kept.details.map(({ settlement, packed }) => ({
    settlement,
    packed: new Uint8Array(packed),
  }));
  const file = joinWorldFile(name, new Uint8Array(kept.record), details);
  const url = URL.createObjectURL(new Blob([file], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}.palimpsest`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), READ_LIMIT);
}

/** The parts of a world file, each still packed. */
export interface WorldFile {
  name: string;
  packed: Blob;
  details: { settlement: number; packed: Blob }[];
}

/**
 * Takes a world file apart. Only the first line is read here, so that a file which is no world,
 * however large, is refused at once.
 */
export async function readWorldFile(file: Blob): Promise<WorldFile> {
  const head = readWorldFileHead(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()));
  return {
    name: head.name,
    packed: file.slice(head.world.from, head.world.to),
    details: head.details.map(({ settlement, from, to }) => ({
      settlement,
      packed: file.slice(from, to),
    })),
  };
}
