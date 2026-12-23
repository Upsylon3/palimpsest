import { joinWorldFile, splitWorldFile } from "@palimpsest/core";
import type { KeptWorld } from "./kept-world.js";
import { readRecord } from "./store.js";

/** Long enough for the first line of any world file, which holds the name. */
const HEAD_BYTES = 4096;

/** How long a browser may take to read a download it was given, ms. */
const READ_LIMIT = 60_000;

/** Gives the reader a kept world as a file. */
export async function downloadWorld({ id, name }: KeptWorld): Promise<void> {
  const packed = await readRecord(id);
  if (packed === null) throw new Error("The world is no longer kept in this browser");
  const type = "application/octet-stream";
  const url = URL.createObjectURL(
    new Blob([joinWorldFile(name, new Uint8Array(packed))], { type }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}.palimpsest`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), READ_LIMIT);
}

/**
 * The name and the packed record in a world file. Only the first line is read here, so that a file
 * which is no world, however large, is refused at once.
 */
export async function readWorldFile(file: Blob): Promise<{ name: string; packed: Blob }> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  const { name, packed } = splitWorldFile(head);
  return { name, packed: file.slice(head.length - packed.length) };
}
