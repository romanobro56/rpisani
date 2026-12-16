const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hour = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

/** Visits by weekday and hour; a stronger color means more. `heat[0]` is Sunday. */
export function Heatmap({ heat }: { heat: number[][] }) {
  const max = Math.max(1, ...heat.flat());
  return (
    <div className="admin-scroll">
      <table className="heat">
        <tbody>
          {heat.map((row, d) => (
            <tr key={d}>
              <th scope="row">{DAYS[d].slice(0, 3)}</th>
              {row.map((n, h) => {
                const text = `${DAYS[d]} ${hour(h)}: ${n} ${n === 1 ? "visit" : "visits"}`;
                return (
                  <td key={h} title={text}>
                    {/* Four steps, so a single visit is still visible next to a busy hour. */}
                    <span className={`heat__cell heat__cell--${n ? Math.ceil((n / max) * 4) : 0}`} />
                    <span className="sr-only">{n}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot aria-hidden="true">
          <tr>
            <td />
            {[0, 6, 12, 18].map((h) => (
              <td key={h} colSpan={6}>{hour(h)}</td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
