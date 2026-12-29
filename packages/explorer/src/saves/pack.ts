import { SaveError } from "@palimpsest/core";

/**
 * A record as it is stored and as it stands in a file: gzip, a third of its size. Each of its
 * pieces is packed before the next is asked for, so that they never lie in memory together.
 */
export async function pack(pieces: Iterable<Uint8Array<ArrayBuffer>>): Promise<ArrayBuffer> {
  const { readable, writable } = new CompressionStream("gzip");
  const write = async (): Promise<void> => {
    const writer = writable.getWriter();
    for (const piece of pieces) await writer.write(piece);
    await writer.close();
  };
  const [packed] = await Promise.all([new Response(readable).arrayBuffer(), write()]);
  return packed;
}

export async function unpack(packed: BlobPart): Promise<Uint8Array> {
  const unpacked = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  try {
    return new Uint8Array(await new Response(unpacked).arrayBuffer());
  } catch (error) {
    throw new SaveError("damaged", error);
  }
}
