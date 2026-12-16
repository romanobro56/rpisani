import { and, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { pageViews, siteClicks } from "@/db/schema";
import { isViewKey } from "@/lib/view-key";

const MAX_SECONDS = 30 * 60;
const MAX_CLICKS_PER_VIEW = 30;

const whole = (v: unknown, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0;

/**
 * Pages report here as the visitor reads and leaves: time on screen, scroll depth, clicks out.
 * Public, so it can only add to a view recorded in the last day, found by that view's random key.
 * The numbers are running totals, so a repeated or late report does no harm.
 */
export async function POST(request: Request): Promise<Response> {
  const done = new Response(null, { status: 204 });
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 2000) return done;
    body = JSON.parse(text);
  } catch {
    return done;
  }
  if (!body || typeof body !== "object" || !isViewKey(body.key)) return done;

  const db = await getDb();
  const thisView = and(eq(pageViews.viewKey, body.key), gt(pageViews.createdAt, new Date(Date.now() - 86_400_000)));
  const [view] = await db
    .update(pageViews)
    .set({
      seconds: sql`greatest(coalesce(${pageViews.seconds}, 0), ${whole(body.seconds, MAX_SECONDS)}::int)`,
      scroll: sql`greatest(coalesce(${pageViews.scroll}, 0), ${whole(body.scroll, 100)}::int)`,
      interacted: sql`coalesce(${pageViews.interacted}, false) or ${body.interacted === true}::boolean`,
    })
    .where(thisView)
    .returning({ hash: pageViews.visitorHash, path: pageViews.path });

  if (view && typeof body.click === "string" && body.click) {
    const made = await db.$count(siteClicks, eq(siteClicks.viewKey, body.key));
    if (made < MAX_CLICKS_PER_VIEW) {
      await db.insert(siteClicks).values({
        viewKey: body.key,
        visitorHash: view.hash,
        path: view.path,
        target: body.click.slice(0, 200),
      });
    }
  }
  return done;
}
