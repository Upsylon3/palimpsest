/** What some keys do on the map and on the globe alike, besides moving it. */
export interface MapKeys {
  /** `Y`: type a year. */
  onTypeYear?: () => void;
  /** The space bar: play the years, or stop them. */
  onPlay?: () => void;
  /** `1` to `9`; the map views are `1` to `7`. */
  onDigit?: (digit: number) => void;
  /** `P`: draw the map in the other style. */
  onOtherStyle?: () => void;
}

/** Does what a pressed key stands for, when it is one of these. */
export function pressKey(
  e: KeyboardEvent,
  to: { [K in keyof MapKeys]: MapKeys[K] | undefined },
): void {
  const key = e.key.toLowerCase();
  if (key === "y") to.onTypeYear?.();
  else if (key === " ") {
    if (!e.repeat) to.onPlay?.();
  } else if (key === "p") to.onOtherStyle?.();
  else if (/^[1-9]$/.test(key) && to.onDigit !== undefined) to.onDigit(Number(key));
  else return;
  e.preventDefault();
}
