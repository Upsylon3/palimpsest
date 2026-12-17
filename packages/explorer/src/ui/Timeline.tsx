import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";

export interface TimelineProps {
  /** The present: years run from 0 to this. */
  years: number;
  /** The year the map shows. */
  year: number;
  onYear(year: number): void;
  /** A year typed into the field and entered: a jump, which the page history records. */
  onYearTyped?(year: number): void;
  ref?: Ref<TimelineHandle>;
}

/** What the map screen can ask of the timeline: open the year field (the map's `Y` key). */
export interface TimelineHandle {
  typeYear(): void;
}

/** The year typed, clamped to 0..years, or null when it is not a whole number. */
export function parseYear(text: string, years: number): number | null {
  if (!/^\s*-?\d+\s*$/.test(text)) return null;
  return Math.min(years, Math.max(0, Number(text)));
}

/** The steps of the buttons and of Page Up and Page Down. */
const STEPS = [
  { by: -10, label: "Back 10 years", text: "−10" },
  { by: -1, label: "Back 1 year", text: "−1" },
  { by: 1, label: "Forward 1 year", text: "+1" },
  { by: 10, label: "Forward 10 years", text: "+10" },
] as const;

const clamp = (year: number, years: number): number =>
  Math.min(years, Math.max(0, Math.round(year)));

/**
 * The timeline: a labelled range from the dawn (year 0) to the present, buttons for -10, -1, +1,
 * +10 and the present, and the year as text. The range follows the pointer or the keys at once,
 * but a change of year is handed on at most once per animation frame, so a fast drag asks the map
 * for the latest year only. The year text is not a live region (it would be read on every frame
 * of a drag); a hidden status line says the year once a drag or a key press ends, or a button is
 * pressed.
 */
export function Timeline({ years, year, onYear, onYearTyped, ref }: TimelineProps) {
  // The value the range shows while a change waits for its frame; null once it is applied.
  const [pending, setPending] = useState<number | null>(null);
  const wanted = useRef<number | null>(null);
  const frame = useRef(0);
  const [announced, setAnnounced] = useState("");
  const onYearRef = useRef(onYear);
  onYearRef.current = onYear;

  const flush = useCallback(() => {
    frame.current = 0;
    const value = wanted.current;
    wanted.current = null;
    setPending(null);
    if (value !== null) onYearRef.current(value);
  }, []);
  const request = useCallback(
    (value: number) => {
      wanted.current = value;
      setPending(value);
      if (frame.current === 0) frame.current = requestAnimationFrame(flush);
    },
    [flush],
  );
  useEffect(
    () => () => {
      if (frame.current !== 0) cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  const shown = pending ?? year;
  const say = (value: number): void => setAnnounced(`Year ${value}`);

  // The year field, in place of the year's text while it is open; the focus goes back on close.
  const [draft, setDraft] = useState<string | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const yearButton = useRef<HTMLButtonElement>(null);
  const openField = useCallback(() => {
    const active = document.activeElement;
    returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setDraft(String(wanted.current ?? year));
  }, [year]);
  useImperativeHandle(ref, () => ({ typeYear: openField }), [openField]);
  const closeField = (refocus: boolean): void => {
    setDraft(null);
    if (!refocus) return;
    const back = returnTo.current?.isConnected ? returnTo.current : null;
    // After React puts the button back.
    requestAnimationFrame(() => (back ?? yearButton.current)?.focus());
  };
  const onFieldKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeField(true);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const typed = parseYear(e.currentTarget.value, years);
      if (typed === null) return;
      closeField(true);
      say(typed);
      onYearTyped?.(typed);
    }
  };
  const press = (target: number): void => {
    const next = clamp(target, years);
    request(next);
    say(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // Arrows step by 1 as the range does; Page Up and Page Down step by 10 (the range's own step is 10 %).
    if (e.key !== "PageUp" && e.key !== "PageDown") return;
    e.preventDefault();
    request(clamp(shown + (e.key === "PageUp" ? 10 : -10), years));
  };
  const settled = (): void => say(wanted.current ?? shown);
  const keySettled = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (/^(Arrow(Left|Right|Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key)) settled();
  };

  return (
    <div className="timeline" role="group" aria-label="Timeline">
      <div className="timeline-track">
        <label htmlFor="timeline-range">Year</label>
        <input
          id="timeline-range"
          type="range"
          min={0}
          max={years}
          step={1}
          value={shown}
          onChange={(e) => request(clamp(e.currentTarget.valueAsNumber, years))}
          onKeyDown={onKeyDown}
          onKeyUp={keySettled}
          onPointerUp={settled}
          onBlur={() => setAnnounced("")}
        />
        {draft === null ? (
          <button
            ref={yearButton}
            type="button"
            className="timeline-year quiet"
            title="Type a year (Y)"
            onClick={openField}
          >
            Year {shown}
          </button>
        ) : (
          <input
            className="timeline-year-field"
            type="text"
            inputMode="numeric"
            aria-label="Go to year"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={onFieldKey}
            onBlur={() => closeField(false)}
          />
        )}
      </div>
      <div className="timeline-buttons">
        {STEPS.map(({ by, label, text }) => (
          <button
            key={label}
            type="button"
            className="quiet"
            aria-label={label}
            onClick={() => press(shown + by)}
          >
            {text}
          </button>
        ))}
        <button type="button" className="quiet" aria-label="Present" onClick={() => press(years)}>
          Present
        </button>
      </div>
      <span className="visually-hidden" role="status">
        {announced}
      </span>
    </div>
  );
}
