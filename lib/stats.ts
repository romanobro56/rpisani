import "server-only";
import { count, eq, sum } from "drizzle-orm";
import { getDb } from "@/db";
import { blogPosts, comments, feedPosts, media, pageViews } from "@/db/schema";

// Counts of what is on the site. Who visits it is in lib/analytics.ts.

export type ContentStats = {
  allTimeViews: number;
  blogPublished: number;
  blogDrafts: number;
  feedPublished: number;
  feedDrafts: number;
  comments: number;
  pendingComments: number;
  hiddenComments: number;
  mediaCount: number;
  mediaBytes: number;
};

export async function getContentStats(): Promise<ContentStats> {
  const db = await getDb();
  const [allTime, blogCounts, feedCounts, commentCounts, mediaTotals] = await Promise.all([
    db.select({ n: count() }).from(pageViews),
    db.select({ status: blogPosts.status, n: count() }).from(blogPosts).groupBy(blogPosts.status),
    db.select({ status: feedPosts.status, n: count() }).from(feedPosts).groupBy(feedPosts.status),
    db.select({ status: comments.status, n: count() }).from(comments).groupBy(comments.status),
    db
      .select({ n: count(), bytes: sum(media.totalBytes).mapWith(Number) })
      .from(media)
      .where(eq(media.status, "ready")),
  ]);
  const statusCount = (rows: { status: string; n: number }[], s: string) => rows.find((r) => r.status === s)?.n ?? 0;

  return {
    allTimeViews: allTime[0]?.n ?? 0,
    blogPublished: statusCount(blogCounts, "published"),
    blogDrafts: statusCount(blogCounts, "draft"),
    feedPublished: statusCount(feedCounts, "published"),
    feedDrafts: statusCount(feedCounts, "draft"),
    comments: statusCount(commentCounts, "visible"),
    pendingComments: statusCount(commentCounts, "pending"),
    hiddenComments: statusCount(commentCounts, "hidden"),
    mediaCount: mediaTotals[0]?.n ?? 0,
    mediaBytes: mediaTotals[0]?.bytes ?? 0,
  };
}
