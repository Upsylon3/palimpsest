import type { Details } from "../plan/details";
import type { Migration } from "./migrations";
import { decode, encode } from "./record";

/** What details kept in an older format need to become today's `Details`, as `MIGRATIONS` for worlds. */
const DETAILS_MIGRATIONS: readonly Migration[] = [];

/** The details of a settlement as bytes. They have a format of their own, beside that of the world. */
export const encodeDetails = (details: Details): Uint8Array<ArrayBuffer> =>
  encode(details, DETAILS_MIGRATIONS.length + 1);

/** Throws a `SaveError` when the bytes give none. */
export const decodeDetails = (record: Uint8Array): Details =>
  decode(record, DETAILS_MIGRATIONS) as unknown as Details;
