import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import { useReader } from "./reader.js";
import {
  figuresOf,
  groupMarks,
  MARKS_APART,
  MARKS_APART_TOUCH,
  xOfYear,
  type MarkGroup,
  type TimelineMark,
} from "./timeline-scale.js";

export interface TimelineProps {
  /** The present: years run from 0 to this. */
  years: number;
  /** The year the map shows. */
  year: number;
  onYear(year: number): void;
  /** A year typed into the field and entered: a jump, which the page history records. */
  onYearTyped?(year: number): void;
  /** The open page's events marked above the scale, by year. */
  marks?: readonly TimelineMark[];
  /** What happened at an event, in a sentence. */
  tellEvent?(event: number): string;
  /** A mark clicked: a jump to its year. */
  onMark?(year: number): void;
  /** Whether the years go by on their own. */
  isPlaying?: boolean;
  /** Plays the years on, or stops them. */
  onPlay?(): void;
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

const NO_MARKS: readonly TimelineMark[] = [];
const NO_TEXT = (): string => "";

/** The steps of the buttons on either side of the year. */
const STEPS_BACK = [
  { by: -10, label: "Back 10 years", text: "−10" },
  { by: -1, label: "Back 1 year", text: "−1" },
] as const;
const STEPS_ON = [
  { by: 1, label: "Forward 1 year", text: "+1" },
  { by: 10, label: "Forward 10 years", text: "+10" },
] as const;

const clamp = (year: number, years: number): number =>
  Math.min(years, Math.max(0, Math.round(year)));

/** The width of an element, CSS px, followed as it changes. */
function useWidth(): [ref: (el: HTMLElement | null) => (() => void) | undefined, width: number] {
  const [width, setWidth] = useState(480);
  const ref = useCallback((el: HTMLElement | null) => {
    if (el === null || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/**
 * The timeline: a button that plays the years, a labelled range from the dawn (year 0) to the
 * present over a scale of centuries, and under it the year between buttons for -10, -1, +1 and
 * +10, and one for the present. The range follows the pointer or the keys at once, but a change of
 * year is handed on at most once per animation frame, so a fast drag asks the map for the latest
 * year only. The year text is not a live region (it would be read on every frame of a drag); a
 * hidden status line says the year once a drag or a key press ends, or a button is pressed.
 */
export function Timeline({
  years,
  year,
  onYear,
  onYearTyped,
  marks = NO_MARKS,
  tellEvent = NO_TEXT,
  onMark,
  isPlaying = false,
  onPlay,
  ref,
}: TimelineProps) {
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
  // Enter and Escape give the focus back once the button is back; a blur (the focus went
  // elsewhere, or the field was removed) leaves it where it is.
  const refocus = useRef(false);
  const closeField = (giveBack: boolean): void => {
    if (giveBack) refocus.current = true;
    setDraft(null);
  };
  useEffect(() => {
    if (draft !== null || !refocus.current) return;
    refocus.current = false;
    const back = returnTo.current?.isConnected ? returnTo.current : null;
    (back ?? yearButton.current)?.focus();
  }, [draft]);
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
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !isPlaying) setAnnounced(`Year ${year}`);
    wasPlaying.current = isPlaying;
  }, [isPlaying, year]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === " ") {
      e.preventDefault();
      if (!e.repeat) onPlay?.();
      return;
    }
    // Arrows step by 1 as the range does; Page Up and Page Down step by 10 (the range's own step is 10 %).
    if (e.key !== "PageUp" && e.key !== "PageDown") return;
    e.preventDefault();
    request(clamp(shown + (e.key === "PageUp" ? 10 : -10), years));
  };
  const settled = (): void => say(wanted.current ?? shown);
  const keySettled = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (/^(Arrow(Left|Right|Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key)) settled();
  };

  const [range, width] = useWidth();
  const figures = useMemo(() => figuresOf(years, width), [years, width]);
  const scale = {
    "--century": `${10000 / years}%`,
    "--gone": `${(100 * shown) / years}%`,
  } as CSSProperties;
  const stepButton = ({ by, label, text }: { by: number; label: string; text: string }) => (
    <button
      key={label}
      type="button"
      className="quiet"
      aria-label={label}
      onClick={() => press(shown + by)}
    >
      {text}
    </button>
  );

  return (
    <div className="timeline" role="group" aria-label="Timeline">
      <div className="timeline-track">
        <button
          type="button"
          className="quiet timeline-play"
          aria-label={isPlaying ? "Stop the years" : "Play the years"}
          title={isPlaying ? "Stop (Space)" : "Play the years (Space)"}
          onClick={onPlay}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            {isPlaying ? (
              <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />
            ) : (
              <path d="M3 1.5v13l11-6.5z" />
            )}
          </svg>
        </button>
        <div className="timeline-range" ref={range}>
          <div className="timeline-scale" style={scale} aria-hidden="true" />
          <input
            id="timeline-range"
            type="range"
            aria-label="Year"
            min={0}
            max={years}
            step={1}
            value={shown}
            onChange={(e) => request(clamp(e.currentTarget.valueAsNumber, years))}
            onKeyDown={onKeyDown}
            onKeyUp={keySettled}
            // Whoever takes hold of the thumb wants it to stay.
            onPointerDown={() => isPlaying && onPlay?.()}
            onPointerUp={settled}
            onBlur={() => setAnnounced("")}
          />
          <div className="timeline-figures" aria-hidden="true">
            {figures.map((y) => (
              <span key={y} style={{ left: `${xOfYear(y, years, width)}px` }}>
                {y}
              </span>
            ))}
          </div>
          {marks.length > 0 && (
            <Marks
              marks={marks}
              tellEvent={tellEvent}
              years={years}
              year={shown}
              width={width}
              onMark={onMark}
            />
          )}
        </div>
      </div>
      <div className="timeline-buttons">
        {STEPS_BACK.map(stepButton)}
        {draft === null ? (
          <button
            ref={yearButton}
            type="button"
            className="timeline-year"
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
        {STEPS_ON.map(stepButton)}
        <button
          type="button"
          className="quiet timeline-present"
          aria-label="Present"
          title="Go to the present"
          onClick={() => press(years)}
        >
          <span>Present</span>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M2 2.5v11L11 8zM12 2.5h2v11h-2z" />
          </svg>
        </button>
      </div>
      <span className="visually-hidden" role="status">
        {announced}
      </span>
    </div>
  );
}

const isTouch = (): boolean => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/**
 * The open page's events over the scale. A mark lights its event on the map and shows its card,
 * and goes to its year on a click. Marks that would touch are one, with their number, and a click
 * on it lists them above the timeline. All of them are one stop for Tab, and the arrow keys move
 * between them.
 */
function Marks({
  marks,
  tellEvent,
  years,
  year,
  width,
  onMark,
}: {
  marks: readonly TimelineMark[];
  tellEvent: (event: number) => string;
  years: number;
  year: number;
  width: number;
  onMark: ((year: number) => void) | undefined;
}) {
  const reader = useReader();
  const id = useId();
  const groups = useMemo(
    () => groupMarks(marks, years, width, isTouch() ? MARKS_APART_TOUCH : MARKS_APART),
    [marks, years, width],
  );
  const [at, setAt] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The group whose events are listed, by the first of them.
  const [listed, setListed] = useState<number | null>(null);
  const keyOf = (g: MarkGroup): number => g.marks[0]!.event;
  const open = groups.findIndex((g) => g.marks.length > 1 && keyOf(g) === listed);
  const rows = useMemo(
    () => (groups[open]?.marks ?? []).map((m) => ({ ...m, text: tellEvent(m.event) })),
    [groups, open, tellEvent],
  );
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const el = list.current;
    (el?.querySelector<HTMLElement>("[aria-current]") ?? el?.querySelector("button"))?.focus();
  }, [open]);

  const moveMark = (e: KeyboardEvent<HTMLButtonElement>, i: number): void => {
    const to = e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowRight" ? i + 1 : -1;
    if (to < 0 || to >= groups.length) return;
    e.preventDefault();
    setAt(to);
    buttons.current[to]?.focus();
  };
  const onListKey = (e: KeyboardEvent<HTMLUListElement>): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      buttons.current[open]?.focus();
      setListed(null);
      return;
    }
    const all = [...e.currentTarget.querySelectorAll("button")];
    const row = all.findIndex((el) => el === document.activeElement);
    const to = { ArrowDown: row + 1, ArrowUp: row - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[to]?.focus();
  };
  /** The event's light on the map, and with `anchor` its card. */
  const lights = (mark: TimelineMark, hasCard: boolean) => {
    const ref = { kind: "event", id: mark.event } as const;
    return {
      onPointerEnter: (e: { currentTarget: Element }) =>
        reader.hover(ref, hasCard ? e.currentTarget : undefined),
      onPointerLeave: () => reader.unhover(ref),
      onFocus: (e: FocusEvent) => {
        if (e.currentTarget.matches(":focus-visible"))
          reader.hover(ref, hasCard ? e.currentTarget : undefined);
      },
      onBlur: () => reader.unhover(ref),
    };
  };

  return (
    // It can take the focus so that a click in it keeps it in here where buttons take none (Safari).
    <div
      tabIndex={-1}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setListed(null);
      }}
    >
      <div className="timeline-marks" role="group" aria-label="Events of the open page">
        {groups.map((group, i) => {
          const [first] = group.marks;
          const last = group.marks[group.marks.length - 1]!;
          const isOne = group.marks.length === 1;
          const several = `${group.marks.length} events, years ${first!.year} to ${last.year}`;
          const light = isOne ? lights(first!, true) : null;
          const from = xOfYear(first!.year, years, width);
          const place = {
            left: `${group.x}px`,
            "--from": `${from - group.x}px`,
            "--span": `${xOfYear(last.year, years, width) - from}px`,
          } as CSSProperties;
          return (
            <button
              key={keyOf(group)}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              className={isOne ? "timeline-mark" : "timeline-mark is-several"}
              style={place}
              aria-label={isOne ? `Year ${first!.year}: ${tellEvent(first!.event)}` : several}
              title={isOne ? undefined : several}
              aria-expanded={isOne ? undefined : i === open}
              aria-controls={i === open ? id : undefined}
              tabIndex={i === Math.min(at, groups.length - 1) ? 0 : -1}
              onKeyDown={(e) => moveMark(e, i)}
              onClick={() => {
                if (isOne) onMark?.(first!.year);
                else setListed(i === open ? null : keyOf(group));
              }}
              {...light}
              onFocus={(e) => {
                setAt(i);
                light?.onFocus(e);
              }}
            >
              {isOne ? null : <span>{group.marks.length}</span>}
            </button>
          );
        })}
      </div>
      {open >= 0 && (
        <ul id={id} ref={list} className="mark-list" onKeyDown={onListKey}>
          {rows.map((mark) => (
            <li key={mark.event}>
              <button
                type="button"
                aria-current={mark.year === year ? "date" : undefined}
                onClick={() => onMark?.(mark.year)}
                {...lights(mark, false)}
              >
                <span>{mark.year}</span> {mark.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
