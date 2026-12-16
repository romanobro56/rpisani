import Link from "next/link";
import { RankTable } from "./RankTable";
import { VisitorTable } from "./VisitorTable";
import { placeName, rankPages, rankVisitors, UNKNOWN_SOURCE, type DayStats } from "@/lib/analytics";

const nf = new Intl.NumberFormat("en-US");

function hourLabel(h: number): string {
  return `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;
}

/** One day's breakdown, opened by clicking a bar on the views chart. */
export function DayDetail({ stats, closeHref }: { stats: DayStats; closeHref: string }) {
  const title = new Date(`${stats.day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const { visitors, hours, hiddenBots } = stats;
  const views = visitors.reduce((n, v) => n + v.views.length, 0);
  const maxHour = Math.max(1, ...hours);

  return (
    <div className="admin-card day-detail" id="day-detail">
      <div className="day-detail__head">
        <h3>{title}</h3>
        <Link href={closeHref} scroll={false} className="admin-small">
          Close
        </Link>
      </div>
      <p className="admin-muted">
        {nf.format(views)} {views === 1 ? "view" : "views"} from {nf.format(visitors.length)}{" "}
        {visitors.length === 1 ? "visitor" : "visitors"}
        {hiddenBots ? `, with ${nf.format(hiddenBots)} likely ${hiddenBots === 1 ? "bot" : "bots"} hidden` : ""}. Times are
        Eastern.
      </p>

      {visitors.length > 0 && (
        <>
          <h4>By hour</h4>
          <div className="day-hours" role="img" aria-label="Views by hour of the day">
            {hours.map((n, h) => (
              <div key={h} className="day-hours__col" title={`${hourLabel(h)}: ${n} ${n === 1 ? "view" : "views"}`}>
                <span className="day-hours__bar" style={{ height: `${(n / maxHour) * 100}%` }} />
                {n > 0 && <span className="day-hours__n" style={{ bottom: `${(n / maxHour) * 100}%` }}>{n}</span>}
              </div>
            ))}
          </div>
          <div className="day-hours__axis" aria-hidden="true">
            <span>12am</span>
            <span>6am</span>
            <span>12pm</span>
            <span>6pm</span>
            <span>11pm</span>
          </div>

          <div className="day-detail__grid">
            <div>
              <h4>Pages</h4>
              <RankTable rows={rankPages(visitors)} empty="None." />
            </div>
            <div>
              <h4>Came from</h4>
              <RankTable rows={rankVisitors(visitors, (v) => v.source ?? UNKNOWN_SOURCE)} empty="None." />
            </div>
            <div>
              <h4>Places</h4>
              <RankTable rows={rankVisitors(visitors, placeName)} empty="None." />
            </div>
          </div>

          <h4>Visitors</h4>
          <p className="admin-muted admin-small">
            In the order they arrived. A visitor is one browser on one network for this day, so the same person on
            their phone and laptop shows up twice.
          </p>
          <VisitorTable visitors={visitors} />
        </>
      )}
    </div>
  );
}
