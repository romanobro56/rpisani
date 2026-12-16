import Link from "next/link";
import { DayDetail } from "@/components/admin/DayDetail";
import { Heatmap } from "@/components/admin/Heatmap";
import { PathLink, RankTable } from "@/components/admin/RankTable";
import { ViewsChart } from "@/components/admin/ViewsChart";
import { VisitorTable } from "@/components/admin/VisitorTable";
import { getAnalytics, getDayStats, isDay, PERIODS, UNKNOWN_SOURCE, type Analytics, type Change, type Period } from "@/lib/analytics";
import { requireAdmin } from "@/lib/auth";
import { formatDuration, formatShortDate } from "@/lib/format";
import { site } from "@/lib/site";

export const metadata = { title: "Analytics" };

const nf = new Intl.NumberFormat("en-US");
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");
const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n === 1 ? one : many}`;

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

function link(days: Period, bots: boolean, day?: string): string {
  const q = new URLSearchParams();
  if (days !== 30) q.set("days", String(days));
  if (bots) q.set("bots", "1");
  if (day) q.set("day", day);
  return `/admin/analytics/${q.size ? `?${q}` : ""}`;
}

function changeText({ now, before }: Change, days: number): string {
  if (before === null) return `no earlier ${days} days to compare`;
  if (!before) return `none in the ${days} days before`;
  const change = Math.round((now / before - 1) * 100);
  return change ? `${change > 0 ? "up" : "down"} ${Math.abs(change)}% on the ${days} days before` : `same as the ${days} days before`;
}

/** A card whose title asks a question and whose first line answers it. */
function Card({ title, answer, note, children }: { title: string; answer?: React.ReactNode; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="admin-card">
      <h3>{title}</h3>
      {answer && <p className="admin-answer">{answer}</p>}
      {children}
      {note && <p className="admin-muted admin-small admin-card__note">{note}</p>}
    </div>
  );
}

function busiest(heat: number[][]): string | null {
  const days = heat.map((row) => row.reduce((a, b) => a + b, 0));
  // The best four-hour stretch says more than a single hour on a quiet site.
  const hours = Array.from({ length: 24 }, (_, h) => heat.reduce((n, row) => n + row[h], 0));
  const blocks = Array.from({ length: 21 }, (_, h) => hours.slice(h, h + 4).reduce((a, b) => a + b, 0));
  const start = blocks.indexOf(Math.max(...blocks));
  const label = (h: number) => `${h % 12 || 12}${h % 24 < 12 ? "am" : "pm"}`;
  return Math.max(...days) ? `Busiest on ${WEEKDAYS[days.indexOf(Math.max(...days))]}, and between ${label(start)} and ${label(start + 4)}.` : null;
}

function sourceAnswer(a: Analytics): React.ReactNode {
  const total = a.sources.reduce((n, s) => n + s.visitors, 0);
  const known = a.sources.filter((s) => s.label !== UNKNOWN_SOURCE);
  const knownCount = known.reduce((n, s) => n + s.visitors, 0);
  if (!total) return null;
  if (!known.length) return "Nobody arrived with a known source.";
  return (
    <>
      <strong>{known[0].label}</strong> sends the most. {pct(knownCount, total)} of visitors have a known source.
    </>
  );
}

type Props = { searchParams: Promise<{ days?: string; bots?: string; day?: string }> };

export default async function AnalyticsPage({ searchParams }: Props) {
  await requireAdmin();
  const params = await searchParams;
  const days = PERIODS.find((p) => String(p) === params.days) ?? 30;
  const showBots = params.bots === "1";
  const day = isDay(params.day) ? params.day : undefined;
  const [a, dayStats] = await Promise.all([getAnalytics(days, showBots), day ? getDayStats(day, showBots) : null]);

  const allVisitors = a.people.now + a.bots.visitors;
  const since = a.detailSince ? `Recorded since ${formatShortDate(a.detailSince)}.` : "Recorded from the first visit after this update.";
  const aiHits = a.crawlers.filter((c) => c.group.startsWith("AI")).reduce((n, c) => n + c.hits, 0);
  const crawlerHits = a.crawlers.reduce((n, c) => n + c.hits, 0);

  return (
    <>
      <div className="admin-head">
        <h1>Analytics</h1>
      </div>

      <nav className="admin-tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={link(p, showBots)} className={p === days ? "is-active" : undefined} aria-current={p === days ? "page" : undefined}>
            {p} days
          </Link>
        ))}
        <Link href={link(days, !showBots, day)} scroll={false} className="admin-tabs__end" role="switch" aria-checked={showBots}>
          <i className={`far ${showBots ? "fa-square-check" : "fa-square"}`} aria-hidden="true"></i> Show likely bots
        </Link>
      </nav>

      <div className="stat-tiles">
        <div className="stat-tile">
          <span className="stat-tile__label">Visitors</span>
          <span className="stat-tile__value">{nf.format(a.people.now)}</span>
          <span className="stat-tile__sub">{changeText(a.people, days)}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile__label">Pages they viewed</span>
          <span className="stat-tile__value">{nf.format(a.views.now)}</span>
          <span className="stat-tile__sub">{changeText(a.views, days)}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile__label">Typical visit</span>
          <span className="stat-tile__value">{a.medianSeconds === null ? "–" : formatDuration(a.medianSeconds)}</span>
          <span className="stat-tile__sub">{a.medianSeconds === null ? "no visits timed yet" : "median time on the site"}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile__label">Likely bots</span>
          <span className="stat-tile__value">{pct(a.bots.visitors, allVisitors)}</span>
          <span className="stat-tile__sub">
            {nf.format(a.bots.visitors)} of {plural(allVisitors, "visitor")}, not in the other numbers
          </span>
        </div>
      </div>

      <Card
        title="How many people visit?"
        note={
          <>
            Click a day for its visitors. People are counted per day, so someone who comes back on three days counts three
            times. “Unclear” visits opened a page and gave no other sign. Your own visits aren’t counted on any browser
            you’ve signed in on.
            {a.truncated && " There was too much traffic to load it all, so the oldest days are incomplete."}
          </>
        }
      >
        <ViewsChart data={a.daily} selected={day} href={link(days, showBots)} />
      </Card>

      {dayStats && <DayDetail stats={dayStats} closeHref={link(days, showBots)} />}

      <div className="admin-grid">
        <Card
          title="Where do they come from?"
          answer={sourceAnswer(a)}
          note={
            <>
              Apps, messages and typed-in addresses don’t say where a visit came from. To find out, add a name to links you
              share: <code>{site.url}/?ref=resume</code>
            </>
          }
        >
          <RankTable rows={a.sources} empty="No visitors yet." />
          {a.campaigns.length > 0 && (
            <>
              <h4>Campaigns</h4>
              <RankTable rows={a.campaigns} empty="" />
            </>
          )}
        </Card>
        <Card
          title="Whose networks are they on?"
          answer={a.networks[0] && <>Most often <strong>{a.networks[0].label}</strong>.</>}
          note={`The company or school that provides their connection. Home and phone providers say little; a workplace or campus says a lot. ${since}`}
        >
          <RankTable rows={a.networks} empty="No networks recorded yet." />
        </Card>
        <Card
          title="What do they click?"
          answer={a.clicks[0] && <><strong>{a.clicks[0].target}</strong> gets the most clicks.</>}
          note={`Links to other sites, your résumé and your email address. ${since}`}
        >
          {a.clicks.length ? (
            <RankTable rows={a.clicks.map((c) => ({ label: c.target, visitors: c.visitors, views: c.clicks }))} empty="" count="Clicks" />
          ) : (
            <p className="admin-muted">No clicks recorded yet.</p>
          )}
        </Card>
        <Card title="Where are they?" answer={a.places[0] && <>Most often <strong>{a.places[0].label}</strong>.</>} note={`Estimated from their connection, so the city can be off, and phones often show a distant one. Cities are r${since.slice(1)}`}>
          <RankTable rows={a.places} empty="Place data appears once the site is on Vercel." />
        </Card>
      </div>

      <Card title="What do they read?" note={`“Typical time” is the median time the page was on screen. “Reached the end” is the share who got to the bottom. ${since}`}>
        {a.pages.length ? (
          <table className="admin-table admin-table--rank">
            <thead>
              <tr>
                <th></th>
                <th className="num">Visitors</th>
                <th className="num">Views</th>
                <th className="num">Typical time</th>
                <th className="num">Reached the end</th>
              </tr>
            </thead>
            <tbody>
              {a.pages.slice(0, 15).map((p) => (
                <tr key={p.label}>
                  <td>
                    <span className="rank-bar" style={{ width: `${(p.visitors / a.pages[0].visitors) * 100}%` }} aria-hidden="true" />
                    <span className="rank-label"><PathLink path={p.label} /></span>
                  </td>
                  <td className="num">{nf.format(p.visitors)}</td>
                  <td className="num">{nf.format(p.views)}</td>
                  <td className="num">{p.seconds === null ? "–" : formatDuration(p.seconds)}</td>
                  <td className="num">{p.finished === null ? "–" : `${Math.round(p.finished * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="admin-muted">No views yet.</p>
        )}
      </Card>

      <div className="admin-grid">
        <Card title="When do they visit?" answer={busiest(a.heat)} note="Arrivals by weekday and hour, Eastern time. The stronger the color, the busier.">
          <Heatmap heat={a.heat} />
        </Card>
        <Card title="What do they use?" note={since}>
          <RankTable rows={a.software} empty="No browsers recorded yet." limit={7} />
        </Card>
      </div>

      <Card title="Who visited most recently?" note="Each row is one browser on one network for one day. Hover a label for the reason behind it.">
        {a.recent.length ? <VisitorTable visitors={a.recent} showDay /> : <p className="admin-muted">No visitors yet.</p>}
      </Card>

      <div className="admin-grid">
        <Card
          title="Which crawlers say who they are?"
          answer={
            crawlerHits > 0 && (
              <>
                <strong>{pct(aiHits, crawlerHits)}</strong> of their {plural(crawlerHits, "request")} came from AI companies.
              </>
            )
          }
          note="These announce a name, so they are never counted as visitors. Anyone can claim a name, so treat it as a claim. “Answering someone” means a person asked that AI about your page."
        >
          {a.crawlers.length ? (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Crawler</th>
                  <th className="num">Requests</th>
                  <th className="num">Pages</th>
                  <th className="num">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {a.crawlers.slice(0, 15).map((c) => (
                  <tr key={c.name}>
                    <td>
                      {c.name}
                      {c.group !== "Other" && <div className="admin-muted admin-small">{c.group}</div>}
                    </td>
                    <td className="num">{nf.format(c.hits)}</td>
                    <td className="num">{nf.format(c.pages)}</td>
                    <td className="num">{formatShortDate(c.last)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="admin-muted">None recorded yet.</p>
          )}
        </Card>
        <Card
          title="Which visitors are bots in disguise?"
          answer={a.bots.visitors > 0 && <><strong>{plural(a.bots.visitors, "visitor")}</strong> looked like a browser but behaved like a bot.</>}
          note="A best guess. Scrolling, tapping or clicking always counts as a person unless the browser admits to being automated."
        >
          {a.bots.reasons.length ? (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>What gave them away</th>
                  <th className="num">Visitors</th>
                </tr>
              </thead>
              <tbody>
                {a.bots.reasons.slice(0, 10).map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <td className="num">{nf.format(r.visitors)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="admin-muted">None spotted.</p>
          )}
        </Card>
      </div>
    </>
  );
}
