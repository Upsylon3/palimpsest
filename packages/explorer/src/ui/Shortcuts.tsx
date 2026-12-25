import { useEffect, useId, useRef, useState } from "react";
import { giveFocusBack } from "./canvas-in-view.js";

/** Every key binding, as the shortcut list shows it. */
export const SHORTCUTS: readonly { keys: string; does: string }[] = [
  {
    keys: "Arrow keys",
    does: "Move the map; on the timeline, a year at a time; in the legend, an entry at a time",
  },
  { keys: "+ and −", does: "Zoom in and out; on the closest zoom, + goes on into a settlement" },
  { keys: "Enter", does: "Open what is at the centre of the map" },
  { keys: "Page Up, Page Down", does: "Ten years forward or back on the timeline" },
  { keys: "Home, End", does: "The first or the last year on the timeline" },
  { keys: "Space", does: "Play the years, and stop them" },
  { keys: "Y", does: "Type a year" },
  { keys: "1 to 7", does: "Show realms, faiths, peoples, wealth, population, trade or the land" },
  { keys: "P", does: "Turn from the painted map to the classic one, and back" },
  { keys: "?", does: "This list of keys" },
  {
    keys: "Escape",
    does: "Close a page, the year field or this list; give every entry of the legend its colour again; leave a settlement's plan; skip the stories",
  },
];

const TEXT_INPUTS = new Set(["text", "search", "number", "email", "url", "tel", "password"]);

/** Whether a key pressed in `target` is typing: in a text field, a text area or editable text. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type);
}

/**
 * The list of keyboard shortcuts, a dialog ("Keyboard shortcuts") that `?` opens from anywhere
 * but a text field. Escape, `?`, the Close button or a click outside it closes it, and the focus
 * goes back to where it was.
 */
export function Shortcuts() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      const at = document.activeElement;
      returnTo.current = at instanceof HTMLElement && at !== document.body ? at : null;
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) dialog.current?.focus();
    else if (wasOpen.current) {
      const back = returnTo.current;
      returnTo.current = null;
      giveFocusBack(back);
    }
    wasOpen.current = open;
  }, [open]);

  if (!open) return null;
  const close = (): void => setOpen(false);
  return (
    <div className="shortcuts-backdrop" onClick={close}>
      <div
        ref={dialog}
        className="shortcuts"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "?") {
            e.preventDefault();
            e.stopPropagation();
            close();
          } else if (e.key === "Tab") {
            // The one control inside keeps the focus while the list is open.
            e.preventDefault();
            closeButton.current?.focus();
          }
        }}
      >
        <h2 id={id}>Keyboard shortcuts</h2>
        <dl>
          {SHORTCUTS.map((s) => (
            <div key={s.keys}>
              <dt>
                <kbd>{s.keys}</kbd>
              </dt>
              <dd>{s.does}</dd>
            </div>
          ))}
        </dl>
        <button ref={closeButton} type="button" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
