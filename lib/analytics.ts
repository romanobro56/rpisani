import "server-only";
import { and, desc, gte, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { crawlerHits, pageViews, siteClicks } from "@/db/schema";
import { crawlerGroup, type CrawlerGroup } from "./crawlers";
import { fromDateInput } from "./format";
import { site } from "./site";
import { toVisitors, type Visitor } from "./visitors";

// Everything the Analytics page shows. Visitors have to be compared with each other to spot
// crawlers, so rows are loaded and worked out here rather than in SQL.

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

const DAY = 86_400_000;
const MAX_ROWS = 40_000;

export type Ranked = { label: string; views: number; visitors: number };
export type DailyPoint = { day: string; person: number; unclear: number; bot: number; visitors: number };
export type PageRow = Ranked & { seconds: number | null; finished: number | null };
export type Change = { now: number; before: number | null };
export type CrawlerRow = { name: string; group: CrawlerGroup; hits: number; pages: number; last: Date };

export type Analytics = {
  days: Period;
  daily: DailyPoint[];
  /** Visitors (per day) left after likely bots are removed, whatever the filter shows. */
  people: Change;
  views: Change;
  medianSeconds: number | null;
  bots: { visitors: number; views: number; reasons: { label: string; visitors: number }[] };
  sources: Ranked[];
  campaigns: Ranked[];
  networks: Ranked[];
  places: Ranked[];
  pages: PageRow[];
  clicks: { target: string; clicks: number; visitors: number }[];
  software: Ranked[];
  /** Visits by weekday (0 = Sunday) and hour, Eastern. */
  heat: number[][];
  crawlers: CrawlerRow[];
  recent: Visitor[];
  /** When the detailed tracking (networks, reading time, clicks) has its first data. */
  detailSince: Date | null;
  /** True if there was more traffic than one page load can work through. */
  truncated: boolean;
};

export const UNKNOWN_SOURCE = "Unknown";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: site.timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: site.timeZone, hour: "numeric", hourCycle: "h23" });
export const localDay = (d: Date) => dayFmt.format(d);
export const localHour = (d: Date) => Number(hourFmt.format(d));

/** YYYY-MM-DD for each of the last `n` days in the site's time zone, oldest first. */
function lastDays(n: number): string[] {
  const noon = fromDateInput(localDay(new Date())).getTime();
  return Array.from({ length: n }, (_, i) => localDay(new Date(noon - (n - 1 - i) * DAY)));
}

/** True for a YYYY-MM-DD string that is a real calendar date. */
export function isDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

async function loadVisitors(since: Date, until?: Date): Promise<{ visitors: Visitor[]; truncated: boolean }> {
  const db = await getDb();
  const [rows, clicks] = await Promise.all([
    db
      .select({
        hash: pageViews.visitorHash, path: pageViews.path, at: pageViews.createdAt, viewKey: pageViews.viewKey,
        referrer: pageViews.referrer, tag: pageViews.tag, campaign: pageViews.campaign, seconds: pageViews.seconds,
        scroll: pageViews.scroll, interacted: pageViews.interacted, country: pageViews.country, region: pageViews.region,
        city: pageViews.city, network: pageViews.network, device: pageViews.device, browser: pageViews.browser,
        os: pageViews.os, signals: pageViews.signals,
      })
      .from(pageViews)
      .where(and(gte(pageViews.createdAt, since), until && lt(pageViews.createdAt, until)))
      .orderBy(desc(pageViews.createdAt), desc(pageViews.id))
      .limit(MAX_ROWS),
    db
      .select({ hash: siteClicks.visitorHash, target: siteClicks.target, path: siteClicks.path, at: siteClicks.createdAt })
      .from(siteClicks)
      .where(and(gte(siteClicks.createdAt, since), until && lt(siteClicks.createdAt, until)))
      .orderBy(desc(siteClicks.createdAt))
      .limit(MAX_ROWS),
  ]);
  return { visitors: toVisitors(rows.reverse(), clicks.reverse()), truncated: rows.length === MAX_ROWS };
}

const viewCount = (vs: Visitor[]) => vs.reduce((n, v) => n + v.views.length, 0);

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Counts visitors and their views by a label; visitors without one are left out. */
export function rankVisitors(vs: Visitor[], label: (v: Visitor) => string | null): Ranked[] {
  const m = new Map<string, Ranked>();
  for (const v of vs) {
    const l = label(v);
    if (!l) continue;
    const e = m.get(l) ?? { label: l, views: 0, visitors: 0 };
    e.visitors++;
    e.views += v.views.length;
    m.set(l, e);
  }
  return [...m.values()].sort((a, b) => b.visitors - a.visitors || b.views - a.views);
}

export function rankPages(vs: Visitor[]): PageRow[] {
  const m = new Map<string, { views: number; people: Set<string>; seconds: number[]; finished: number }>();
  for (const v of vs) {
    for (const x of v.views) {
      const e = m.get(x.path) ?? { views: 0, people: new Set<string>(), seconds: [], finished: 0 };
      e.views++;
      e.people.add(v.hash);
      if (x.seconds !== null) {
        e.seconds.push(x.seconds);
        if ((x.scroll ?? 0) >= 90) e.finished++;
      }
      m.set(x.path, e);
    }
  }
  return [...m]
    .map(([label, e]) => ({
      label,
      views: e.views,
      visitors: e.people.size,
      seconds: median(e.seconds),
      finished: e.seconds.length ? e.finished / e.seconds.length : null,
    }))
    .sort((a, b) => b.visitors - a.visitors || b.views - a.views);
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string | null): string {
  if (!code) return "Unknown";
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "Amherst, MA" at home, "Dublin, Ireland" abroad, and just the country when that is all there is. */
export function placeName(v: Pick<Visitor, "city" | "region" | "country">): string {
  if (!v.city) return countryName(v.country);
  if (v.city === countryName(v.country)) return v.city; // Singapore, Hong Kong
  return v.country === "US" ? [v.city, v.region].filter(Boolean).join(", ") : `${v.city}, ${countryName(v.country)}`;
}

export async function getAnalytics(days: Period, showBots: boolean): Promise<Analytics> {
  const keys = lastDays(days);
  const before = new Set(lastDays(days * 2).slice(0, days));
  const inPeriod = new Set(keys);
  const db = await getDb();

  const [{ visitors, truncated }, crawlerRows, [oldest], [detail]] = await Promise.all([
    loadVisitors(new Date(Date.now() - (days * 2 + 1) * DAY)),
    db
      .select({
        name: crawlerHits.bot,
        hits: sql<number>`sum(${crawlerHits.hits})`.mapWith(Number),
        pages: sql<number>`count(distinct ${crawlerHits.path})`.mapWith(Number),
        last: sql<string>`max(${crawlerHits.lastSeen})`,
      })
      .from(crawlerHits)
      .where(gte(crawlerHits.day, keys[0]))
      .groupBy(crawlerHits.bot),
    db.select({ at: pageViews.createdAt }).from(pageViews).orderBy(pageViews.createdAt).limit(1),
    db.select({ at: pageViews.createdAt }).from(pageViews).where(sql`${pageViews.viewKey} is not null`).orderBy(pageViews.createdAt).limit(1),
  ]);

  const current = visitors.filter((v) => inPeriod.has(localDay(v.first)));
  const previous = visitors.filter((v) => before.has(localDay(v.first)) && v.kind !== "bot");
  // Only compare with a period that was recorded from its start.
  const comparable = Boolean(oldest && localDay(oldest.at) <= [...before][0]);
  const people = current.filter((v) => v.kind !== "bot");
  const bots = current.filter((v) => v.kind === "bot");
  const shown = showBots ? current : people;

  const byDay = new Map<string, DailyPoint>(keys.map((day) => [day, { day, person: 0, unclear: 0, bot: 0, visitors: 0 }]));
  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const v of shown) {
    const day = localDay(v.first);
    const p = byDay.get(day);
    if (p) {
      p[v.kind] += v.views.length;
      p.visitors++;
    }
    heat[new Date(`${day}T12:00:00Z`).getUTCDay()][localHour(v.first)]++;
  }

  const clicks = new Map<string, { target: string; clicks: number; people: Set<string> }>();
  for (const v of shown) {
    for (const c of v.clicks) {
      const e = clicks.get(c.target) ?? { target: c.target, clicks: 0, people: new Set<string>() };
      e.clicks++;
      e.people.add(v.hash);
      clicks.set(c.target, e);
    }
  }

  const timed = people.filter((v) => v.views.some((x) => x.seconds !== null));
  return {
    days,
    daily: [...byDay.values()],
    people: { now: people.length, before: comparable ? previous.length : null },
    views: { now: viewCount(people), before: comparable ? viewCount(previous) : null },
    medianSeconds: median(timed.map((v) => v.views.reduce((n, x) => n + (x.seconds ?? 0), 0))),
    bots: {
      visitors: bots.length,
      views: viewCount(bots),
      reasons: rankVisitors(bots, (v) => v.why).map(({ label, visitors: n }) => ({ label, visitors: n })),
    },
    sources: rankVisitors(shown, (v) => v.source ?? UNKNOWN_SOURCE),
    campaigns: rankVisitors(shown, (v) => v.views.find((x) => x.campaign)?.campaign ?? null),
    networks: rankVisitors(shown, (v) => v.network),
    places: rankVisitors(shown, (v) => (v.city || v.country ? placeName(v) : null)),
    pages: rankPages(shown),
    clicks: [...clicks.values()]
      .map((c) => ({ target: c.target, clicks: c.clicks, visitors: c.people.size }))
      .sort((a, b) => b.visitors - a.visitors || b.clicks - a.clicks),
    software: rankVisitors(shown, (v) => (v.browser && v.os ? `${v.browser} on ${v.os}` : null)),
    heat,
    crawlers: crawlerRows
      .map((r) => ({ ...r, group: crawlerGroup(r.name), last: new Date(r.last) }))
      .sort((a, b) => b.hits - a.hits),
    recent: [...shown].reverse().slice(0, 25),
    detailSince: detail?.at ?? null,
    truncated,
  };
}

export type DayStats = { day: string; hours: number[]; visitors: Visitor[]; hiddenBots: number };

/** Everyone who visited on one local day, with the views of each hour. */
export async function getDayStats(day: string, showBots: boolean): Promise<DayStats> {
  const noon = fromDateInput(day).getTime();
  const { visitors } = await loadVisitors(new Date(noon - 1.5 * DAY), new Date(noon + 1.5 * DAY));
  // Neighbouring days are loaded too, so a sweep that runs past midnight is still recognised.
  const all = visitors.filter((v) => localDay(v.first) === day);
  const shown = showBots ? all : all.filter((v) => v.kind !== "bot");
  const hours = Array.from({ length: 24 }, () => 0);
  for (const v of shown) for (const x of v.views) hours[localHour(x.at)]++;
  return { day, hours, visitors: shown, hiddenBots: all.length - shown.length };
}

/** Views per path over the last 30 days without likely bots, for the post lists. */
export async function getViewsByPath(): Promise<Map<string, number>> {
  const { visitors } = await loadVisitors(new Date(Date.now() - 30 * DAY));
  return new Map(rankPages(visitors.filter((v) => v.kind !== "bot")).map((p) => [p.label, p.views]));
}
