import type { EntityRef } from "@palimpsest/core";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ReaderContext, type Reader } from "./reader.js";
import { sameRef } from "./refs.js";

/** How long the pointer (or the focus) rests on a name before its card shows, ms. */
export const CARD_DELAY_MS = 400;

interface Shown {
  ref: EntityRef;
  text: string;
  left: number;
  top: number;
  /** The top of the link: a card with no room below it goes above. */
  above: number;
  /** The list it stands beside, when it does (`data-cards="beside"`). */
  list: DOMRect | null;
}

/**
 * Gives the links inside it a reader that also shows a one-line card under a name the pointer or
 * the focus rests on for CARD_DELAY_MS, tied to the link by `aria-describedby`, and hides it as
 * soon as the name is left or opened. In a list whose every row is there to be pointed at (the
 * legend, `data-cards="beside"`) the card stands beside the list, or it would cover the next rows.
 * A link that leaves the page while it is hovered (a new page,
 * a new legend) is unhovered after the render that took it away, since it never says it was left.
 * Everything else goes to `base`.
 */
export function CardReader({
  base,
  text,
  children,
}: {
  base: Reader;
  text: (ref: EntityRef) => string;
  children: ReactNode;
}) {
  const id = useId();
  const [shown, setShown] = useState<Shown | null>(null);
  const pending = useRef<{ ref: EntityRef; anchor: Element; timer: number } | null>(null);
  const described = useRef<Element | null>(null);
  /** The link the pointer or the focus is on, while it is. */
  const hovered = useRef<{ ref: EntityRef; anchor: Element } | null>(null);
  const textNow = useRef(text);
  textNow.current = text;

  const reader = useMemo<Reader>(() => {
    const hide = (): void => {
      if (pending.current !== null) window.clearTimeout(pending.current.timer);
      pending.current = null;
      described.current?.removeAttribute("aria-describedby");
      described.current = null;
      setShown(null);
    };
    return {
      ...base,
      open: (ref) => {
        hide();
        base.open(ref);
      },
      hover: (ref, anchor) => {
        base.hover(ref, anchor);
        hide();
        hovered.current = anchor === undefined ? null : { ref, anchor };
        // Only a link gets a card: a search hit lit from the keyboard has nothing to sit under.
        if (anchor === undefined) return;
        const timer = window.setTimeout(() => {
          const said = textNow.current(ref);
          if (said === "") return;
          const box = anchor.getBoundingClientRect();
          const list = anchor.closest('[data-cards="beside"]')?.getBoundingClientRect() ?? null;
          anchor.setAttribute("aria-describedby", id);
          described.current = anchor;
          const at =
            list === null
              ? { left: box.left, top: box.bottom + 6 }
              : { left: list.right + 8, top: box.top };
          setShown({ ref, text: said, ...at, above: box.top, list });
        }, CARD_DELAY_MS);
        pending.current = { ref, anchor, timer };
      },
      unhover: (ref) => {
        if (hovered.current !== null && sameRef(hovered.current.ref, ref)) hovered.current = null;
        base.unhover(ref);
        if (pending.current !== null && sameRef(pending.current.ref, ref)) hide();
        else setShown((was) => (was !== null && sameRef(was.ref, ref) ? null : was));
      },
    };
  }, [base, id]);

  useEffect(() => {
    const was = hovered.current;
    if (was !== null && !was.anchor.isConnected) reader.unhover(was.ref);
  });

  // The card says the viewed year's facts: a new year while it shows rewrites it.
  useEffect(() => {
    setShown((was) => (was === null ? was : { ...was, text: text(was.ref) }));
  }, [text]);
  useEffect(
    () => () => {
      if (pending.current !== null) window.clearTimeout(pending.current.timer);
    },
    [],
  );

  // A card that would run off the window's right edge slides left to fit on one line, and one
  // that would run off the bottom (under a mark on the timeline) goes above its link.
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = card.current;
    if (el === null || shown === null) return;
    const box = el.getBoundingClientRect();
    const over = box.right - (window.innerWidth - 8);
    if (over > 0 && shown.list !== null) {
      // No room beside the list: under it.
      el.style.left = `${shown.list.left}px`;
      el.style.top = `${shown.list.bottom + 6}px`;
    } else if (over > 0) el.style.left = `${Math.max(8, shown.left - over)}px`;
    if (box.bottom > window.innerHeight - 8) {
      el.style.top = `${Math.max(8, shown.above - 6 - box.height)}px`;
    }
  }, [shown]);

  return (
    <ReaderContext.Provider value={reader}>
      {children}
      {shown !== null && (
        <div
          ref={card}
          id={id}
          role="tooltip"
          className="hover-card"
          style={{ left: `${shown.left}px`, top: `${shown.top}px` }}
        >
          {shown.text}
        </div>
      )}
    </ReaderContext.Provider>
  );
}
