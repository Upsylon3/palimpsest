import type { Details } from "../plan/details";
import type { Migration } from "./migrations";
import { decode, encode } from "./record";

/** What details kept in an older format need to become today's `Details`, as `MIGRATIONS` for worlds. */
const DETAILS_MIGRATIONS: readonly Migration[] = [
  // Format 2, from 1.1.0 on, says what those who built a place live by. All were drawn as farmers
  // before, and stay as they were drawn.
  (details) => {
    const { plan } = details as { plan: { manners: Record<string, unknown>[]; acre: number } };
    plan.acre = 1;
    for (const manner of plan.manners) manner["way"] = "farming";
    return details;
  },
];

/** The details of a settlement as bytes. They have a format of their own, beside that of the world. */
export const encodeDetails = (details: Details): Uint8Array<ArrayBuffer> =>
  encode(details, DETAILS_MIGRATIONS.length + 1);

/** Throws a `SaveError` when the bytes give none. */
export const decodeDetails = (record: Uint8Array): Details =>
  decode(record, DETAILS_MIGRATIONS) as unknown as Details;
