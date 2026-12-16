import { desc } from "drizzle-orm";
import { ViewsChart } from "@/components/admin/ViewsChart";
import { getDb } from "@/db";
import { comments } from "@/db/schema";
import { getAnalytics } from "@/lib/analytics";
import { requireAdmin } from "@/lib/auth";
import { formatBytes, formatShortDate, truncate } from "@/lib/format";
import { getContentStats } from "@/lib/stats";

export const metadata = { title: "Dashboard" };

const nf = new Intl.NumberFormat("en-US");

export default async function DashboardPage() {
  await requireAdmin();
  const [stats, content] = await Promise.all([getAnalytics(30, false), getContentStats()]);
  const db = await getDb();
  const recentComments = await db.select().from(comments).orderBy(desc(comments.createdAt)).limit(5);
  const lastDays = (n: number) =>
    stats.daily.slice(-n).reduce((t, d) => ({ visitors: t.visitors + d.visitors, views: t.views + d.person + d.unclear }), {
      visitors: 0,
      views: 0,
    });
  const tiles = [
    { label: "Visitors today", ...lastDays(1) },
    { label: "Last 7 days", ...lastDays(7) },
    { label: "Last 30 days", ...lastDays(30) },
  ];

  return (
    <>
      <div className="admin-head">
        <h1>Dashboard</h1>
        <div className="admin-actions">
          <a className="admin-btn admin-btn--primary" href="/admin/posts/new/">
            <i className="fas fa-plus" aria-hidden="true"></i> New post
          </a>
          <a className="admin-btn" href="/admin/blog/new/">
            <i className="fas fa-pen-nib" aria-hidden="true"></i> New blog post
          </a>
        </div>
      </div>

      <div className="stat-tiles">
        {tiles.map((t) => (
          <div className="stat-tile" key={t.label}>
            <span className="stat-tile__label">{t.label}</span>
            <span className="stat-tile__value">{nf.format(t.visitors)}</span>
            <span className="stat-tile__sub">
              {nf.format(t.views)} {t.views === 1 ? "view" : "views"}
            </span>
          </div>
        ))}
        <div className="stat-tile">
          <span className="stat-tile__label">All-time views</span>
          <span className="stat-tile__value">{nf.format(content.allTimeViews)}</span>
          <span className="stat-tile__sub">including bots</span>
        </div>
      </div>

      <div className="admin-card">
        <h3>Page views, last 30 days</h3>
        <ViewsChart data={stats.daily} href="/admin/analytics/" />
        <p className="admin-small">
          <span className="admin-muted">
            Likely bots are left out ({nf.format(stats.bots.views)} views). Click a day to see who visited.
          </span>{" "}
          <a href="/admin/analytics/">See all analytics →</a>
        </p>
      </div>

      <div className="admin-grid">
        <div className="admin-card">
          <h3>Content</h3>
          <table className="admin-table">
            <tbody>
              <tr>
                <td>
                  <a href="/admin/posts/">Feed posts</a>
                </td>
                <td className="num">{content.feedPublished} published</td>
                <td className="num">{content.feedDrafts} drafts</td>
              </tr>
              <tr>
                <td>
                  <a href="/admin/blog/">Blog posts</a>
                </td>
                <td className="num">{content.blogPublished} published</td>
                <td className="num">{content.blogDrafts} drafts</td>
              </tr>
              <tr>
                <td>
                  <a href="/admin/comments/">Comments</a>
                </td>
                <td className="num">
                  {content.pendingComments ? (
                    <a href="/admin/comments/?status=pending">{content.pendingComments} to approve</a>
                  ) : (
                    `${content.comments} visible`
                  )}
                </td>
                <td className="num">{content.hiddenComments} hidden</td>
              </tr>
              <tr>
                <td>
                  <a href="/admin/media/">Media</a>
                </td>
                <td className="num">{content.mediaCount} files</td>
                <td className="num">{formatBytes(content.mediaBytes)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="admin-card">
          <h3>Recent comments</h3>
          {recentComments.length ? (
            <ul className="admin-list">
              {recentComments.map((c) => (
                <li key={c.id}>
                  <strong>{c.authorName}</strong> <span className="admin-muted">{formatShortDate(c.createdAt)}</span>
                  {c.status === "hidden" && <span className="badge-status badge-status--draft">Hidden</span>}
                  {c.status === "pending" && <span className="badge-status badge-status--draft">Awaiting approval</span>}
                  <div>{truncate(c.body, 120)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-muted">No comments yet.</p>
          )}
          <p className="admin-small">
            <a href="/admin/comments/">Manage comments →</a>
          </p>
        </div>
      </div>
    </>
  );
}
