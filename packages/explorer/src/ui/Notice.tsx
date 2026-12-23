import type { ReactNode } from "react";

interface Props {
  /** `alert` for what went wrong, `status` for what is good to know. */
  role: "alert" | "status";
  onDismiss: () => void;
  children: ReactNode;
}

/** A sentence above the timeline, there until it is dismissed. */
export function Notice({ role, onDismiss, children }: Props) {
  return (
    <div className="notice" role={role}>
      <p>{children}</p>
      <button type="button" className="quiet" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
