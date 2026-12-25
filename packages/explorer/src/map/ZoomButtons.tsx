/** Two buttons that zoom in and out about the middle. */
export function ZoomButtons({
  className = "",
  onZoom,
}: {
  className?: string;
  onZoom: (inwards: boolean) => void;
}) {
  return (
    <div className={`zoom-controls ${className}`} role="group" aria-label="Zoom">
      <button
        type="button"
        className="quiet"
        aria-label="Zoom in"
        title="Zoom in (+)"
        onClick={() => onZoom(true)}
      >
        +
      </button>
      <button
        type="button"
        className="quiet"
        aria-label="Zoom out"
        title="Zoom out (−)"
        onClick={() => onZoom(false)}
      >
        −
      </button>
    </div>
  );
}
