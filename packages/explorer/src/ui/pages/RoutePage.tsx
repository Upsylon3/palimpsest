import { TRADE_INTERVAL } from "@palimpsest/core";
import { PageFrame, type PageProps } from "./PageFrame.js";
import { YearLink } from "../Sentence.js";

/** The rows the volume list shows at most: longer routes group their decades. */
const VOLUME_ROWS = 15;

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/**
 * The page of a trade route: its ends, mode, goods and the provinces it runs through, its trade by
 * decade (a small bar list, each with its value), then its history.
 */
export function RoutePage(props: PageProps) {
  const { world, entity, state } = props;
  const r = world.society.history.routes[entity.id];
  const show = r !== undefined && r.opened <= state.year;
  return (
    <PageFrame {...props} eventsTitle="History">
      {show && (
        <VolumeList
          volume={r.volume}
          opened={r.opened}
          closed={r.closed}
          year={state.year}
          years={world.society.history.years}
        />
      )}
    </PageFrame>
  );
}

/** A route's loads a year over its life, by decade or by groups of decades, those after the viewed year fainter. */
function VolumeList({
  volume,
  opened,
  closed,
  year,
  years,
}: {
  volume: Float32Array;
  opened: number;
  closed: number;
  year: number;
  years: number;
}) {
  const first = Math.floor(opened / TRADE_INTERVAL);
  const last = Math.floor((closed < 0 ? years : closed) / TRADE_INTERVAL);
  const span = Math.max(1, Math.ceil((last - first + 1) / VOLUME_ROWS));
  const rows: { from: number; to: number; value: number }[] = [];
  for (let k = first; k <= last; k += span) {
    const end = Math.min(last, k + span - 1);
    let total = 0;
    for (let i = k; i <= end; i++) total += volume[i] ?? 0;
    rows.push({
      from: k * TRADE_INTERVAL,
      to: Math.min(years, (end + 1) * TRADE_INTERVAL - 1),
      value: total / (end - k + 1),
    });
  }
  const most = Math.max(1, ...rows.map((x) => x.value));
  return (
    <section className="page-volume">
      <h3>Trade</h3>
      <table className="volume-list">
        <caption>
          Loads a year{span > 1 ? `, averaged over ${span} decades` : ", by decade"}
        </caption>
        <tbody>
          {rows.map((x) => (
            <tr key={x.from} className={x.from > year ? "later" : undefined}>
              <th scope="row">
                <YearLink year={x.from} text={`Year ${x.from}`} />–
                <YearLink year={x.to} text={String(x.to)} />
              </th>
              <td>
                <span
                  className="volume-bar"
                  style={{ width: `${(100 * x.value) / most}%` }}
                  aria-hidden="true"
                />
              </td>
              <td className="volume-value">{grouped.format(x.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
