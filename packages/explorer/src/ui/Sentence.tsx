import { isYearPart, type EntityRef, type SentencePart } from "@palimpsest/core";
import { useReader, type Reader } from "./reader.js";

interface Props {
  parts: readonly SentencePart[];
}

/**
 * The pointer and focus handlers of a link to `ref`: a click opens its page (the address does not
 * change), and hovering or focusing it lights it up on the map.
 */
export function linkHandlers(reader: Reader, ref: EntityRef) {
  return {
    onClick: (e: { preventDefault(): void }) => {
      e.preventDefault();
      reader.open(ref);
    },
    onPointerEnter: (e: { currentTarget: Element }) => reader.hover(ref, e.currentTarget),
    onPointerLeave: () => reader.unhover(ref),
    onFocus: (e: { currentTarget: Element }) => reader.hover(ref, e.currentTarget),
    onBlur: () => reader.unhover(ref),
  };
}

/** A year that moves the timeline there; the page stays open. */
export function YearLink({ year, text }: { year: number; text: string }) {
  const reader = useReader();
  return (
    <a
      className="year-link"
      href={`#year-${year}`}
      title={`Go to Year ${year}`}
      onClick={(e) => {
        e.preventDefault();
        reader.goToYear(year);
      }}
    >
      {text}
    </a>
  );
}

/** A link, after a chip of the colour its subject has on the map when it has one. */
function Linked({ reader, part }: { reader: Reader; part: { ref: EntityRef; text: string } }) {
  const chip = reader.chip(part.ref);
  const link = (
    <a
      className={part.ref.kind === "book" ? "page-link book-title" : "page-link"}
      href={`#${part.ref.kind}-${part.ref.id}`}
      {...linkHandlers(reader, part.ref)}
    >
      {part.text}
    </a>
  );
  if (chip === null) return link;
  // The chip and its name stay on one line.
  return (
    <span className="chipped">
      <span className="chip" aria-hidden="true" style={{ backgroundColor: chip }} />
      {link}
    </span>
  );
}

/**
 * A sentence of text and links, as the core gives it: each linked part is an anchor to the page of
 * the entity it names. A line feed in a text part is a line break.
 */
export function Sentence({ parts }: Props) {
  const reader = useReader();
  return (
    <>
      {parts.map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{part}</span>
        ) : isYearPart(part) ? (
          <YearLink key={i} year={part.year} text={part.text} />
        ) : (
          <Linked key={i} reader={reader} part={part} />
        ),
      )}
    </>
  );
}
