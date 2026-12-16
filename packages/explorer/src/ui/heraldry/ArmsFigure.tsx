import { blazon, type Arms as ArmsRecord } from "@palimpsest/core";
import { Arms } from "./Arms.js";

/** Arms beside a page's title; `of` says whose they are in the image's text alternative. */
export function ArmsFigure({ arms, of }: { arms: ArmsRecord; of?: string }) {
  return (
    <div className="page-arms">
      <Arms
        arms={arms}
        size={64}
        label={of === undefined ? undefined : `Arms of ${of}: ${blazon(arms)}`}
      />
    </div>
  );
}
