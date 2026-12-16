// Works out who a visitor probably is. Pure functions with no database or Next imports, so the
// rules can change at any time and apply to everything already recorded.

export type Kind = "person" | "unclear" | "bot";

export type View = {
  path: string;
  at: Date;
  viewKey: string | null;
  referrer: string | null;
  tag: string | null;
  campaign: string | null;
  seconds: number | null;
  scroll: number | null;
  interacted: boolean | null;
};

export type Visitor = {
  hash: string;
  kind: Kind;
  /** One line saying what the guess is based on. */
  why: string;
  first: Date;
  last: Date;
  country: string | null;
  region: string | null;
  city: string | null;
  network: string | null;
  device: string;
  browser: string | null;
  os: string | null;
  /** Null when nothing says where they came from. */
  source: string | null;
  signals: string[];
  views: View[];
  clicks: { target: string; path: string; at: Date }[];
};

// ---- Browser and system -----------------------------------------------------------------------

export function parseUserAgent(ua: string): { browser: string; os: string } {
  const browser =
    /LinkedInApp/i.test(ua) ? "LinkedIn app"
    : /Instagram/i.test(ua) ? "Instagram app"
    : /FBAN|FBAV/i.test(ua) ? "Facebook app"
    : /Snapchat/i.test(ua) ? "Snapchat app"
    : /musical_ly|TikTok/i.test(ua) ? "TikTok app"
    : /Discord/i.test(ua) ? "Discord app"
    : /Slack/i.test(ua) ? "Slack app"
    : /Edg(e|A|iOS)?\//i.test(ua) ? "Edge"
    : /OPR\/|Opera/i.test(ua) ? "Opera"
    : /SamsungBrowser/i.test(ua) ? "Samsung Internet"
    : /DuckDuckGo/i.test(ua) ? "DuckDuckGo"
    : /Firefox|FxiOS/i.test(ua) ? "Firefox"
    : /Chrome|CriOS|Chromium/i.test(ua) ? "Chrome"
    : /Safari/i.test(ua) ? "Safari"
    : "Other";
  const os =
    /iPhone|iPod/.test(ua) ? "iPhone"
    : /iPad/.test(ua) ? "iPad"
    : /Android/.test(ua) ? "Android"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Macintosh/.test(ua) ? "Mac"
    : /Windows/.test(ua) ? "Windows"
    : /Linux|X11/.test(ua) ? "Linux"
    : "Other";
  return { browser, os };
}

// ---- Sources ----------------------------------------------------------------------------------

const SOURCES: [RegExp, string][] = [
  [/(^|\.)linkedin\.|^lnkd\.in$/, "LinkedIn"],
  [/^com\.google\.android\.gm$|^mail\.google\.com$/, "Gmail"],
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)github\.(com|io)$/, "GitHub"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)facebook\.com$|^fb\.me$/, "Facebook"],
  [/(^|\.)reddit\.com$|^redd\.it$/, "Reddit"],
  [/^t\.co$|(^|\.)twitter\.com$|(^|\.)x\.com$/, "X"],
  [/(^|\.)youtube\.com$|^youtu\.be$/, "YouTube"],
  [/(^|\.)buymeacoffee\.com$/, "Buy Me a Coffee"],
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, "ChatGPT"],
  [/(^|\.)claude\.ai$/, "Claude"],
  [/(^|\.)perplexity\.ai$/, "Perplexity"],
  [/^news\.ycombinator\.com$/, "Hacker News"],
];

/** "LinkedIn" for linkedin.com, lnkd.in and the LinkedIn Android app; the host itself when unknown. */
export function sourceName(host: string): string {
  return SOURCES.find(([re]) => re.test(host))?.[1] ?? host;
}

const IN_APP: Record<string, string> = {
  "LinkedIn app": "LinkedIn",
  "Instagram app": "Instagram",
  "Facebook app": "Facebook",
  "Snapchat app": "Snapchat",
  "TikTok app": "TikTok",
  "Discord app": "Discord",
  "Slack app": "Slack",
};

// ---- Networks ---------------------------------------------------------------------------------

const HOSTING =
  /amazon|\baws\b|google(?!.*fiber)|microsoft|azure|alibaba|aliyun|tencent|huawei|byte ?dance|digital ?ocean|linode|akamai connected|ovh|hetzner|vultr|constant company|choopa|oracle|contabo|leaseweb|m247|datacamp|cdn77|scaleway|online s\.?a\.?s|ucloud|baidu|hostinger|godaddy|namecheap|psychz|quadranet|colocrossing|zenlayer|fly\.io|render\b|hosting|\bhost\b|\bvps\b|data ?cent(er|re)|\bcolo\b|cloud(?!flare)|server/i;

/** True for companies that rent out servers. Homes, phones, offices and campuses don't connect from these. */
export function isHosting(network: string | null): boolean {
  return Boolean(network && HOSTING.test(network));
}

// ---- The guess --------------------------------------------------------------------------------

const SWEEP_WINDOW = 3 * 3_600_000;
const SWEEP_MIN = 4;

/**
 * Crawlers that spread themselves over many addresses: several "visitors" within a few hours, none
 * with a source, none opening the homepage, and nearly every one on a different page. Friends
 * opening a link you shared land on the same page, so they don't match.
 */
export function findSweeps(visitors: Omit<Visitor, "kind" | "why">[]): Set<string> {
  const c = visitors
    .filter((v) => !v.source && !v.views.some((x) => x.path === "/" || x.interacted))
    .sort((a, b) => a.first.getTime() - b.first.getTime());
  const out = new Set<string>();
  for (const v of c) {
    const near = c.filter((o) => Math.abs(o.first.getTime() - v.first.getTime()) <= SWEEP_WINDOW);
    const pages = new Set(near.map((o) => o.views[0].path)).size;
    if (near.length >= SWEEP_MIN && pages / near.length >= 0.7) out.add(v.hash);
  }
  return out;
}

export function classify(v: Omit<Visitor, "kind" | "why">, inSweep: boolean): { kind: Kind; why: string } {
  const agent = v.signals.find((s) => s.startsWith("agent:"));
  if (agent) return { kind: "bot", why: `AI agent, sent by ${agent.slice(6)}` };
  if (v.signals.includes("webdriver")) return { kind: "bot", why: "Browser says it is run by a script" };
  if (v.clicks.length || v.views.some((x) => x.interacted)) return { kind: "person", why: "Scrolled, tapped or clicked" };
  if (inSweep) return { kind: "bot", why: "Part of a sweep: several visitors, each opening a different page" };
  if (isHosting(v.network)) return { kind: "bot", why: `On a server network (${v.network})` };
  if (v.signals.includes("nolang")) return { kind: "bot", why: "Browser has no language set" };
  if (v.signals.includes("utc")) return { kind: "bot", why: "Clock set to UTC, as servers are" };
  if (v.source) return { kind: "person", why: `Followed a link from ${v.source}` };
  if (v.views.length > 1 && v.views.some((x) => x.path === "/")) {
    return { kind: "person", why: "Opened the homepage and looked around" };
  }
  if (v.views.some((x) => x.seconds !== null)) return { kind: "unclear", why: "Opened the page but never scrolled or tapped" };
  return { kind: "unclear", why: "Not enough to go on" };
}

type Row = View & {
  hash: string;
  country: string | null;
  region: string | null;
  city: string | null;
  network: string | null;
  device: string;
  browser: string | null;
  os: string | null;
  signals: string | null;
};

/** Groups page views (oldest first) into visitors and labels each one. */
export function toVisitors(rows: Row[], clicks: { hash: string; target: string; path: string; at: Date }[]): Visitor[] {
  const byHash = new Map<string, Omit<Visitor, "kind" | "why">>();
  for (const r of rows) {
    let v = byHash.get(r.hash);
    if (!v) {
      v = {
        hash: r.hash, first: r.at, last: r.at, country: r.country, region: r.region, city: r.city, network: r.network,
        device: r.device, browser: r.browser, os: r.os, source: null, signals: [], views: [], clicks: [],
      };
      byHash.set(r.hash, v);
    }
    v.last = r.at;
    v.network ??= r.network;
    v.source ??= r.tag ?? (r.referrer ? sourceName(r.referrer) : null) ?? (r.browser ? (IN_APP[r.browser] ?? null) : null);
    for (const s of r.signals?.split(",") ?? []) if (s && !v.signals.includes(s)) v.signals.push(s);
    v.views.push(r);
  }
  for (const c of clicks) byHash.get(c.hash)?.clicks.push({ target: c.target, path: c.path, at: c.at });
  const all = [...byHash.values()];
  const sweeps = findSweeps(all);
  return all.map((v) => ({ ...v, ...classify(v, sweeps.has(v.hash)) }));
}
