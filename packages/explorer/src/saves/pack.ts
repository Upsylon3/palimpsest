import { SaveError } from "@palimpsest/core";

/** What comes out of `stream` for these bytes. */
const through = (bytes: BlobPart, stream: GenericTransformStream): Promise<ArrayBuffer> =>
  new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();

/** A record as it is stored and as it stands in a file: gzip, a third of its size. */
export const pack = (record: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> =>
  through(record, new CompressionStream("gzip"));

export async function unpack(packed: BlobPart): Promise<Uint8Array> {
  try {
    return new Uint8Array(await through(packed, new DecompressionStream("gzip")));
  } catch (error) {
    throw new SaveError("damaged", error);
  }
}
