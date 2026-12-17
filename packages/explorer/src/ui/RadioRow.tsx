import { useRef } from "react";

interface Props<T extends string> {
  /** The group's accessible name. */
  label: string;
  className: string;
  options: readonly { value: T; label: string; title?: string }[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * Buttons that act as one radio group: one tab stop (the chosen one), the arrow keys (and Home,
 * End) move to and choose the next, as radio buttons do.
 */
export function RadioRow<T extends string>({
  label,
  className,
  options,
  value,
  onChange,
}: Props<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const choose = (i: number): void => {
    const n = options.length;
    const at = (i + n) % n;
    onChange(options[at]!.value);
    buttons.current[at]?.focus();
  };
  const chosen = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <div className={className} role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === chosen}
          tabIndex={i === chosen ? 0 : -1}
          {...(o.title === undefined ? {} : { title: o.title })}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            const to =
              e.key === "ArrowDown" || e.key === "ArrowRight"
                ? i + 1
                : e.key === "ArrowUp" || e.key === "ArrowLeft"
                  ? i - 1
                  : e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? options.length - 1
                      : null;
            if (to === null) return;
            e.preventDefault();
            choose(to);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
