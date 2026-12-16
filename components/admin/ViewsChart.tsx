"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DailyPoint } from "@/lib/analytics";
import type { Kind } from "@/lib/visitors";

const W = 720;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 24, left: 36 };

function niceMax(v: number): number {
  if (v <= 5) return 5;
  const pow = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / pow) * pow;
}

function label(day: string, opts: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

// Bottom to top.
const KINDS: [Kind, string][] = [
  ["person", "People"],
  ["unclear", "Unclear"],
  ["bot", "Likely bots"],
];

const total = (d: DailyPoint) => d.person + d.unclear + d.bot;

/**
 * Daily page views as bars stacked by who was probably reading. Hover or focus a day for its numbers,
 * click or press Enter to open that day's breakdown at `href` with the day added.
 */
export function ViewsChart({ data, selected, href }: { data: DailyPoint[]; selected?: string; href: string }) {
  const router = useRouter();
  const [hover, setHover] = useState<number | null>(null);
  const open = (day: string) =>
    router.push(selected === day ? href : `${href}${href.includes("?") ? "&" : "?"}day=${day}`, { scroll: false });
  const kinds = KINDS.filter(([k]) => k !== "bot" || data.some((d) => d.bot));
  const max = niceMax(Math.max(...data.map(total), 0));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / data.length;
  const barW = Math.max(2, slot - 2); // 2px surface gap between bars
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const active = hover !== null ? data[hover] : null;

  return (
    <div className="views-chart">
      <div className="views-chart__legend">
        {kinds.map(([k, name]) => (
          <span key={k}>
            <i className={`swatch swatch--${k}`} aria-hidden="true" /> {name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Page views per day for the last ${data.length} days`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="views-chart__grid" x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} />
            <text className="views-chart__axis" x={PAD.left - 6} y={y(t) + 4} textAnchor="end">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = PAD.left + i * slot + 1;
          const parts = kinds.filter(([k]) => d[k] > 0);
          let base = 0;
          const bars = parts.map(([k], j) => {
            const bottom = y(base) - (j ? 2 : 0); // 2px surface gap between segments
            base += d[k];
            const top = Math.min(y(base), bottom - 1);
            // Only the top segment is rounded; everything else meets square.
            const r = j === parts.length - 1 ? Math.min(4, barW / 2, bottom - top) : 0;
            return {
              k,
              path: `M${x},${bottom} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${bottom} Z`,
            };
          });
          return (
            <g key={d.day}>
              {(hover === i || selected === d.day) && (
                <rect className="views-chart__band" x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} />
              )}
              {bars.map((b) => (
                <path key={b.k} className={`views-chart__bar views-chart__bar--${b.k}`} d={b.path} />
              ))}
              {/* Hit target spans the full column height, larger than the bar. */}
              <rect
                x={PAD.left + i * slot}
                y={PAD.top}
                width={slot}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-pressed={selected === d.day}
                aria-label={`${label(d.day, { month: "short", day: "numeric" })}: ${total(d)} views, ${d.visitors} visitors`}
                onClick={() => open(d.day)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    open(d.day);
                  }
                }}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
            </g>
          );
        })}
        {[0, Math.floor(data.length / 2), data.length - 1].map((i) => (
          <text
            key={i}
            className="views-chart__axis"
            x={PAD.left + i * slot + slot / 2}
            y={H - 6}
            textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
          >
            {label(data[i].day, { month: "short", day: "numeric" })}
          </text>
        ))}
      </svg>
      {active && hover !== null && (
        <div
          className="views-chart__tip"
          style={{ left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%` }}
          role="status"
        >
          <strong>{label(active.day, { weekday: "short", month: "short", day: "numeric" })}</strong>
          <span>
            {total(active)} {total(active) === 1 ? "view" : "views"}, {active.visitors}{" "}
            {active.visitors === 1 ? "visitor" : "visitors"}
          </span>
          {kinds.map(([k, name]) => (
            <span key={k}>
              <i className={`swatch swatch--${k}`} aria-hidden="true" /> {name}: {active[k]}
            </span>
          ))}
          <span className="views-chart__hint">{selected === active.day ? "Click to close" : "Click for details"}</span>
        </div>
      )}
    </div>
  );
}
