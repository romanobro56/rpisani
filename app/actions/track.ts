"use server";

import { createHash } from "node:crypto";
import { and, count, eq, gt, isNotNull, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { getDb } from "@/db";
import { pageViews } from "@/db/schema";
import { clientIp, isOwnDevice } from "@/lib/auth";
import { isSitePath } from "@/lib/format";
import { networkName } from "@/lib/network";
import { site } from "@/lib/site";
import { isViewKey } from "@/lib/view-key";
import { visitorAddress } from "@/lib/visitor-address";
import { parseUserAgent } from "@/lib/visitors";

const BOT = /bot|crawl|spider|slurp|preview|monitor|headless|lighthouse|curl|wget|python|axios|node-fetch|go-http/i;
const VISITOR_VIEWS_PER_MINUTE = 30;
const SITE_VIEWS_PER_MINUTE = 600;

/** What the page itself can tell us, beyond the request's headers. All optional and untrusted. */
export type ViewDetails = { key?: string; tag?: string; campaign?: string; webdriver?: boolean; noLanguage?: boolean; utcClock?: boolean };

const label = (v: unknown) =>
  (typeof v === "string" && v.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60)) || null;

/**
 * Public Server Action called once per page view.
 * Visitors are counted with a hash of IP + user agent + the day, salted with the server secret, the
 * same approach Plausible uses. Raw IPs are never stored and the hash can't be linked across days.
 */
export async function trackView(path: string, referrer: string, details: ViewDetails = {}): Promise<void> {
  if (typeof path !== "string" || !isSitePath(path) || path.startsWith("/admin")) return;
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return;
  if (await isOwnDevice()) return; // don't count your own visits, signed in or not

  // The site's local day, matching how the dashboard groups views, so one visitor is one hash per dashboard day.
  const day = new Date().toLocaleDateString("en-CA", { timeZone: site.timeZone });
  const secret = process.env.SESSION_SECRET ?? "dev";
  const { ip, country, region, city } = visitorAddress(h, await clientIp());
  const visitorHash = createHash("sha256")
    .update(`${secret}:${day}:${ip}:${ua}`)
    .digest("base64url")
    .slice(0, 24);

  let refHost: string | null = null;
  try {
    if (referrer) {
      const host = new URL(referrer).hostname.replace(/^www\./, "");
      const own = (h.get("host") ?? "").split(":")[0].replace(/^www\./, "");
      if (host && host !== own) refHost = host.slice(0, 120);
    }
  } catch {
    // ignore malformed referrers
  }

  // This endpoint is public, so cap what one visitor, and everyone together, can write per minute.
  const db = await getDb();
  const [recent] = await db
    .select({
      all: count(),
      mine: sql<number>`count(*) filter (where ${pageViews.visitorHash} = ${visitorHash})`.mapWith(Number),
    })
    .from(pageViews)
    .where(gt(pageViews.createdAt, new Date(Date.now() - 60_000)));
  if (recent.mine >= VISITOR_VIEWS_PER_MINUTE || recent.all >= SITE_VIEWS_PER_MINUTE) return;

  // Browsers driven by AI agents such as ChatGPT's sign their requests with the service's address.
  const agent = h.get("signature-agent")?.replace(/^"?https?:\/\/|[/"].*$/g, "");
  const d = details && typeof details === "object" ? details : {};
  const signals = [
    agent && `agent:${label(agent)}`,
    d.webdriver === true && "webdriver",
    d.noLanguage === true && "nolang",
    d.utcClock === true && "utc",
  ].filter(Boolean);

  const viewKey = isViewKey(d.key) ? d.key : null;
  const { browser, os } = parseUserAgent(ua);
  await db
    .insert(pageViews)
    .values({
      path,
      referrer: refHost,
      visitorHash,
      country,
      region,
      city,
      device: /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop",
      browser,
      os,
      tag: label(d.tag),
      campaign: label(d.campaign),
      signals: signals.join(",") || null,
      viewKey,
    })
    .onConflictDoNothing();

  // Looked up once the visitor has their answer, and once per visitor per day.
  after(async () => {
    const mine = eq(pageViews.visitorHash, visitorHash);
    const [known] = await db.select({ id: pageViews.id }).from(pageViews).where(and(mine, isNotNull(pageViews.network))).limit(1);
    if (known) return;
    const network = await networkName(ip);
    if (network) await db.update(pageViews).set({ network }).where(mine);
  });
}
