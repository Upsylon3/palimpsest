import type { EntityRef, SentencePart } from "@palimpsest/core";

interface Props {
  parts: readonly SentencePart[];
  /** Opens the page of a linked entity. */
  onOpen: (ref: EntityRef) => void;
}

/**
 * A sentence of text and links, as the core gives it: each linked part is an anchor that opens
 * the page of the entity it names (a plain click; the address does not change). A line feed in
 * a text part is a line break.
 */
export function Sentence({ parts, onOpen }: Props) {
  return (
    <>
      {parts.map((part, i) =>
        typeof part === "string" ? (
          <span key={i}>{part}</span>
        ) : (
          <a
            key={i}
            className="page-link"
            href={`#${part.ref.kind}-${part.ref.id}`}
            onClick={(e) => {
              e.preventDefault();
              onOpen(part.ref);
            }}
          >
            {part.text}
          </a>
        ),
      )}
    </>
  );
}
