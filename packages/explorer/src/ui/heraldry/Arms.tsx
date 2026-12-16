import { blazon, type Arms as ArmsRecord, type Ordinary, type Tincture } from "@palimpsest/core";
import { useId } from "react";
import { CHARGE_PATHS } from "./charges.js";

/** The tinctures as colours, muted to sit on the map's paper. */
export const TINCTURE_COLOURS: Readonly<Record<Tincture, string>> = {
  or: "#c9a227",
  argent: "#f4f1e8",
  gules: "#a83a32",
  azure: "#34598f",
  vert: "#3f7a4a",
  sable: "#2b2724",
  purpure: "#6b4778",
};

/** The heater shield in a 100 x 120 box: flat chief, straight flanks, a pointed base. */
export const SHIELD = "M4 4 H96 V52 C96 84 74 104 50 116 C26 104 4 84 4 52 Z";

/** Where 1, 2 or 3 charges sit (centre x, centre y, size) beside each ordinary, or alone. */
type Slot = readonly [number, number, number];
const SLOTS: Readonly<Record<Ordinary | "none", readonly (readonly Slot[])[]>> = {
  none: [
    [[50, 54, 46]],
    [
      [30, 50, 30],
      [70, 50, 30],
    ],
    [
      [30, 40, 28],
      [70, 40, 28],
      [50, 80, 28],
    ],
  ],
  bordure: [
    [[50, 54, 40]],
    [
      [32, 50, 26],
      [68, 50, 26],
    ],
    [
      [32, 42, 24],
      [68, 42, 24],
      [50, 78, 24],
    ],
  ],
  chief: [
    [[50, 70, 38]],
    [
      [30, 64, 28],
      [70, 64, 28],
    ],
    [
      [30, 56, 24],
      [70, 56, 24],
      [50, 88, 24],
    ],
  ],
  fess: [
    [[50, 22, 24]],
    [
      [30, 22, 22],
      [70, 22, 22],
    ],
    [
      [30, 22, 22],
      [70, 22, 22],
      [50, 90, 22],
    ],
  ],
  pale: [
    [[20, 52, 22]],
    [
      [20, 52, 22],
      [80, 52, 22],
    ],
    [
      [20, 30, 20],
      [20, 74, 20],
      [80, 52, 20],
    ],
  ],
  bend: [
    [[74, 28, 24]],
    [
      [74, 28, 24],
      [26, 84, 24],
    ],
    [
      [64, 20, 20],
      [86, 44, 20],
      [26, 84, 22],
    ],
  ],
  chevron: [
    [[50, 26, 24]],
    [
      [28, 26, 22],
      [72, 26, 22],
    ],
    [
      [28, 26, 22],
      [72, 26, 22],
      [50, 94, 20],
    ],
  ],
  cross: [
    [[27, 25, 20]],
    [
      [27, 25, 20],
      [73, 25, 20],
    ],
    [
      [27, 25, 20],
      [73, 25, 20],
      [73, 84, 20],
    ],
  ],
  saltire: [
    [[50, 18, 20]],
    [
      [16, 56, 20],
      [84, 56, 20],
    ],
    [
      [16, 56, 20],
      [84, 56, 20],
      [50, 18, 20],
    ],
  ],
};

/** The shape of an ordinary in the 100 x 120 box (the bordure is the shield's own edge). */
const ORDINARY_PATHS: Readonly<Record<Exclude<Ordinary, "bordure">, string>> = {
  fess: "M0 40 H100 V68 H0 Z",
  pale: "M36 0 H64 V120 H36 Z",
  bend: "M-4 10 L10 -4 L104 110 L90 124 Z",
  chevron: "M0 86 L50 40 L100 86 L100 108 L50 62 L0 108 Z",
  cross: "M40 0 H60 V42 H100 V62 H60 V120 H40 V62 H0 V42 H40 Z",
  chief: "M0 0 H100 V34 H0 Z",
  saltire: "M-4 10 L10 -4 L104 110 L90 124 Z M104 10 L90 -4 L-4 110 L10 124 Z",
};

/** The two halves (or quarters) of a divided field: the first tincture's part, then the second's. */
const PARTITION_PATHS: Readonly<Record<string, [string, string]>> = {
  "per-pale": ["M0 0 H50 V120 H0 Z", "M50 0 H100 V120 H50 Z"],
  "per-fess": ["M0 0 H100 V60 H0 Z", "M0 60 H100 V120 H0 Z"],
  "per-bend": ["M0 0 H100 V120 Z", "M0 0 L100 120 H0 Z"],
  quarterly: [
    "M0 0 H50 V60 H0 Z M50 60 H100 V120 H50 Z",
    "M50 0 H100 V60 H50 Z M0 60 H50 V120 H0 Z",
  ],
};

/** A difference is argent, or gules on an argent field, so it shows. */
function differenceTincture(a: ArmsRecord): Tincture {
  return a.field[0] === "argent" ? "gules" : "argent";
}

/**
 * A coat of arms as an SVG heater shield, `size` px wide (and 1.2 times as tall). The field and
 * its partition, the ordinary and the charges are drawn in their tinctures; the charges sit by
 * count (one in the middle, two side by side, three two and one) where the ordinary leaves room;
 * a cadet's difference (a label, a bordure or a canton) is drawn on top. The blazon (or `label`)
 * is the image's text alternative.
 */
export function Arms({
  arms,
  size = 96,
  label,
}: {
  arms: ArmsRecord;
  size?: number;
  /** The text alternative, the blazon by default. */
  label?: string | undefined;
}) {
  const clip = `arms-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const colour = (t: Tincture) => TINCTURE_COLOURS[t];
  const text = label ?? blazon(arms);
  const slots = arms.charge === null ? [] : SLOTS[arms.ordinary ?? "none"][arms.chargeCount - 1]!;
  const charge = arms.charge === null ? null : CHARGE_PATHS[arms.charge];
  const mark = differenceTincture(arms);
  return (
    <svg
      className="arms"
      role="img"
      aria-label={text}
      width={size}
      height={size * 1.2}
      viewBox="0 0 100 120"
    >
      <title>{text}</title>
      <defs>
        <clipPath id={clip}>
          <path d={SHIELD} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        {arms.partition === "plain" ? (
          <rect x={0} y={0} width={100} height={120} fill={colour(arms.field[0])} />
        ) : (
          <>
            <path d={PARTITION_PATHS[arms.partition]![0]} fill={colour(arms.field[0])} />
            <path d={PARTITION_PATHS[arms.partition]![1]} fill={colour(arms.field[1])} />
          </>
        )}
        {arms.ordinary === "bordure" ? (
          <path d={SHIELD} fill="none" stroke={colour(arms.ordinaryTincture)} strokeWidth={16} />
        ) : (
          arms.ordinary !== null && (
            <path
              className="arms-ordinary"
              d={ORDINARY_PATHS[arms.ordinary]}
              fill={colour(arms.ordinaryTincture)}
            />
          )
        )}
        {charge !== null &&
          slots.map(([x, y, s], i) => (
            <path
              key={i}
              className="arms-charge"
              d={charge.d}
              fillRule={charge.rule}
              fill={colour(arms.chargeTincture)}
              vectorEffect="non-scaling-stroke"
              transform={`translate(${x - s / 2} ${y - s / 2}) scale(${s / 100})`}
            />
          ))}
        {arms.difference === "label" && (
          <path
            className="arms-difference"
            d="M22 14 H78 V20 H72 V32 H64 V20 H54 V32 H46 V20 H36 V32 H28 V20 H22 Z"
            fill={colour(mark)}
          />
        )}
        {arms.difference === "canton" && (
          <path className="arms-difference" d="M0 0 H36 V36 H0 Z" fill={colour(mark)} />
        )}
        {arms.difference === "bordure" && (
          <path d={SHIELD} fill="none" stroke={colour(mark)} strokeWidth={12} />
        )}
      </g>
      <path className="arms-outline" d={SHIELD} fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
