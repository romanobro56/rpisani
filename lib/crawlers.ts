import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { crawlerHits } from "@/db/schema";
import { isSitePath } from "./format";
import { site } from "./site";

export type CrawlerGroup = "AI assistant" | "AI training" | "Search engine" | "Link preview" | "Other";

// Crawlers that name themselves. "AI assistant" ones fetch a page because someone asked an AI about it.
const CRAWLERS: [RegExp, string, CrawlerGroup][] = [
  [/ChatGPT-User/i, "ChatGPT (answering someone)", "AI assistant"],
  [/OAI-SearchBot/i, "ChatGPT search", "AI assistant"],
  [/Claude-User/i, "Claude (answering someone)", "AI assistant"],
  [/Claude-SearchBot/i, "Claude search", "AI assistant"],
  [/Perplexity-User/i, "Perplexity (answering someone)", "AI assistant"],
  [/PerplexityBot/i, "Perplexity search", "AI assistant"],
  [/DuckAssistBot/i, "DuckDuckGo AI", "AI assistant"],
  [/MistralAI-User/i, "Mistral (answering someone)", "AI assistant"],
  [/GPTBot/i, "OpenAI GPTBot", "AI training"],
  [/ClaudeBot|anthropic-ai|Claude-Web/i, "Anthropic ClaudeBot", "AI training"],
  [/meta-externalagent/i, "Meta AI", "AI training"],
  [/Bytespider/i, "ByteDance Bytespider", "AI training"],
  [/CCBot/i, "Common Crawl", "AI training"],
  [/Amazonbot/i, "Amazonbot", "AI training"],
  [/Googlebot|GoogleOther|Google-InspectionTool/i, "Google", "Search engine"],
  [/bingbot/i, "Bing", "Search engine"],
  [/Applebot/i, "Apple", "Search engine"],
  [/DuckDuckBot/i, "DuckDuckGo", "Search engine"],
  [/YandexBot/i, "Yandex", "Search engine"],
  [/Baiduspider/i, "Baidu", "Search engine"],
  [/PetalBot/i, "Huawei PetalBot", "Search engine"],
  [/LinkedInBot/i, "LinkedIn preview", "Link preview"],
  [/facebookexternalhit/i, "Facebook or iMessage preview", "Link preview"],
  [/Twitterbot/i, "X preview", "Link preview"],
  [/Slackbot/i, "Slack preview", "Link preview"],
  [/Discordbot/i, "Discord preview", "Link preview"],
  [/WhatsApp/i, "WhatsApp preview", "Link preview"],
  [/TelegramBot/i, "Telegram preview", "Link preview"],
  [/AhrefsBot/i, "Ahrefs", "Other"],
  [/SemrushBot/i, "Semrush", "Other"],
];

const OTHER = "Other crawlers";
// More rows than a real day produces; a flood of made-up paths stops being recorded here.
const MAX_ROWS_PER_DAY = 2000;

export function crawlerGroup(name: string): CrawlerGroup {
  return CRAWLERS.find(([, n]) => n === name)?.[2] ?? "Other";
}

export async function recordCrawler(ua: string, path: string): Promise<void> {
  if (!isSitePath(path)) return;
  const bot = CRAWLERS.find(([re]) => re.test(ua))?.[1] ?? OTHER;
  const day = new Date().toLocaleDateString("en-CA", { timeZone: site.timeZone });
  const db = await getDb();
  await db.execute(sql`
    insert into ${crawlerHits} (day, bot, path)
    select ${day}::date, ${bot}, ${path}
    where (select count(*) from ${crawlerHits} where day = ${day}::date) < ${MAX_ROWS_PER_DAY}
    on conflict (day, bot, path) do update set hits = ${crawlerHits}.hits + 1, last_seen = now()
  `);
}
