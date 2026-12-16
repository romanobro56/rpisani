import { isSitePath } from "@/lib/format";
import type { Ranked } from "@/lib/analytics";

const nf = new Intl.NumberFormat("en-US");

export function PathLink({ path }: { path: string }) {
  // Paths are reported by visitors' browsers; only link the ones that are plainly on this site.
  return isSitePath(path) ? (
    <a href={path} target="_blank" rel="noopener">
      {path}
    </a>
  ) : (
    <>{path}</>
  );
}

/** A labelled list with a bar behind each row, longest first. */
export function RankTable({ rows, empty, limit = 10, count = "Views" }: { rows: Ranked[]; empty: string; limit?: number; count?: string }) {
  if (!rows.length) return <p className="admin-muted">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.visitors));
  const rest = rows.slice(limit);
  return (
    <>
      <table className="admin-table admin-table--rank">
        <thead>
          <tr>
            <th></th>
            <th className="num">Visitors</th>
            <th className="num">{count}</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((r) => (
            <tr key={r.label}>
              <td>
                <span className="rank-bar" style={{ width: `${(r.visitors / max) * 100}%` }} aria-hidden="true" />
                <span className="rank-label" title={r.label}>{r.label}</span>
              </td>
              <td className="num">{nf.format(r.visitors)}</td>
              <td className="num">{nf.format(r.views)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rest.length > 0 && (
        <p className="admin-muted admin-small">
          and {nf.format(rest.length)} more with {nf.format(rest.reduce((n, r) => n + r.visitors, 0))} visitors
        </p>
      )}
    </>
  );
}
