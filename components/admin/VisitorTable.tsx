import { PathLink } from "./RankTable";
import { placeName } from "@/lib/analytics";
import { formatDuration } from "@/lib/format";
import { site } from "@/lib/site";
import type { Kind, Visitor } from "@/lib/visitors";

const KIND: Record<Kind, string> = { person: "Person", unclear: "Unclear", bot: "Likely bot" };
const MAX_TRAIL = 12;

const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: site.timeZone, hour: "numeric", minute: "2-digit" });
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: site.timeZone, month: "short", day: "numeric" });

/** One row per visitor: who they probably are, where they came from and what they did. */
export function VisitorTable({ visitors, showDay = false }: { visitors: Visitor[]; showDay?: boolean }) {
  return (
    <div className="admin-scroll">
      <table className="admin-table visitors">
        <thead>
          <tr>
            <th>When</th>
            <th>Who</th>
            <th>Came from</th>
            <th>What they did</th>
          </tr>
        </thead>
        <tbody>
          {visitors.map((v) => {
            const timed = v.views.some((x) => x.seconds !== null);
            const total = v.views.reduce((n, x) => n + (x.seconds ?? 0), 0);
            return (
              <tr key={v.hash}>
                <td className="visitors__time">
                  {showDay && <div>{day(v.first)}</div>}
                  {time(v.first)}
                  {timed && <div className="admin-muted admin-small">{formatDuration(total)} reading</div>}
                </td>
                <td>
                  <span className={`kind kind--${v.kind}`} title={v.why}>{KIND[v.kind]}</span> {v.country ? placeName(v) : "Place unknown"}
                  {v.network && <div>{v.network}</div>}
                  <div className="admin-muted admin-small">
                    {v.browser && v.os ? `${v.browser} on ${v.os}` : v.device === "mobile" ? "Mobile" : "Desktop"}
                  </div>
                  <div className="admin-muted admin-small">{v.why}</div>
                </td>
                <td>{v.source ?? <span className="admin-muted">Unknown</span>}</td>
                <td>
                  <ol className="visitors__trail">
                    {v.views.slice(0, MAX_TRAIL).map((x, i) => (
                      <li key={i}>
                        <PathLink path={x.path} />
                        {x.seconds !== null && (
                          <span className="admin-muted">
                            {" "}
                            {formatDuration(x.seconds)}
                            {x.scroll ? `, ${x.scroll}% down` : ""}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                  {v.views.length > MAX_TRAIL && (
                    <div className="admin-muted admin-small">and {v.views.length - MAX_TRAIL} more pages</div>
                  )}
                  {v.clicks.map((c, i) => (
                    <div key={i} className="visitors__click">
                      <i className="fas fa-arrow-up-right-from-square" aria-hidden="true"></i> Clicked {c.target}
                    </div>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
