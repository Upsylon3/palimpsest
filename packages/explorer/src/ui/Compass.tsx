/** The atlas compass rose, fixed in the bottom-right corner; north is always up. */
export function Compass() {
  const points = Array.from({ length: 8 }, (_, k) => k);
  return (
    <svg
      className="compass"
      viewBox="-48 -52 96 96"
      width="96"
      height="96"
      role="img"
      aria-label="Compass rose: north is up"
    >
      <circle r="30" className="ring" />
      <circle r="26" className="ring" />
      {points.map((k) => {
        const length = k % 2 === 1 ? 22 : 38;
        return (
          <g key={k} transform={`rotate(${k * 45})`}>
            <path d={`M0 ${-length} L4 0 L0 0 Z`} className="shade" />
            <path d={`M0 ${-length} L-4 0 L0 0 Z`} className="light" />
          </g>
        );
      })}
      <text y="-42" textAnchor="middle" className="north">
        N
      </text>
    </svg>
  );
}
