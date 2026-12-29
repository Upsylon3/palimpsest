import type { Details } from "../plan/details";
import { decode, encode } from "./record";

/** Counts the changes to what details hold, as `SAVE_FORMAT` does those of a world. */
const DETAILS_FORMAT = 4;

/** The details of a settlement as bytes. They have a format of their own, beside that of the world. */
export const encodeDetails = (details: Details): Uint8Array<ArrayBuffer> =>
  encode(details, DETAILS_FORMAT);

/** Throws a `SaveError` when the bytes give none. */
export const decodeDetails = (record: Uint8Array): Details =>
  decode(record, DETAILS_FORMAT) as unknown as Details;
