"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { trackView } from "@/app/actions/track";

const INPUTS = ["pointerdown", "touchstart", "keydown", "wheel"] as const;

function newKey(): string {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/** What to record for a clicked link: another site's address, or a file on this one. Null for ordinary links. */
function clickTarget(a: HTMLAnchorElement): string | null {
  if (a.protocol === "mailto:") return "Email address";
  if (a.protocol !== "http:" && a.protocol !== "https:") return null;
  if (a.origin !== location.origin) return (a.hostname.replace(/^www\./, "") + a.pathname).replace(/\/$/, "");
  return a.pathname.startsWith("/assets/files/") || a.pathname.startsWith("/resume") ? a.pathname : null;
}

/**
 * Records one page view per navigation, then how long it was on screen, how far down the visitor
 * got and which links they left by. Nothing is stored in the browser, so no consent banner is needed.
 */
export function Analytics() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    // Only the first view carries the external referrer and link tag; later ones are internal navigations.
    const landing = first.current;
    first.current = false;
    const query = new URLSearchParams(landing ? location.search : "");
    const key = newKey();

    let seconds = 0;
    let shownAt = document.hidden ? 0 : performance.now();
    let scroll = 0;
    let interacted = false;
    let sent = "";

    const measure = () => {
      const page = document.documentElement;
      if (page.scrollHeight) scroll = Math.max(scroll, Math.min(100, ((window.scrollY + window.innerHeight) / page.scrollHeight) * 100));
    };
    const report = (click?: string) => {
      const onScreen = seconds + (shownAt ? (performance.now() - shownAt) / 1000 : 0);
      const body = JSON.stringify({ key, seconds: Math.round(onScreen), scroll: Math.round(scroll), interacted, click });
      if (body === sent && !click) return;
      sent = body;
      navigator.sendBeacon?.("/api/pulse/", body);
    };

    const recorded = trackView(pathname, landing ? document.referrer : "", {
      key,
      tag: query.get("ref") ?? query.get("utm_source") ?? undefined,
      campaign: query.get("utm_campaign") ?? undefined,
      webdriver: navigator.webdriver === true,
      noLanguage: !navigator.languages?.length,
      utcClock: Intl.DateTimeFormat().resolvedOptions().timeZone === "UTC",
    }).catch(() => {});

    const touched = (e: Event) => {
      if (interacted || !e.isTrusted) return;
      interacted = true;
      measure();
      recorded.then(() => report()); // sent now in case the page never gets to say goodbye
    };
    const moved = (e: PointerEvent) => {
      if (e.movementX || e.movementY) touched(e);
    };
    const visibility = () => {
      if (document.hidden) {
        if (shownAt) seconds += (performance.now() - shownAt) / 1000;
        shownAt = 0;
        report();
      } else {
        shownAt = performance.now();
      }
    };
    const clicked = (e: MouseEvent) => {
      const link = e.isTrusted && e.target instanceof Element ? e.target.closest("a") : null;
      const target = link && clickTarget(link);
      if (!target) return;
      interacted = true;
      report(target);
    };
    const leaving = () => report();

    measure();
    const passive = { passive: true, capture: true } as const;
    for (const name of INPUTS) window.addEventListener(name, touched, passive);
    window.addEventListener("pointermove", moved, passive);
    window.addEventListener("scroll", measure, passive);
    document.addEventListener("click", clicked, passive);
    document.addEventListener("auxclick", clicked, passive);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leaving);
    return () => {
      report(); // moving to another page on this site
      for (const name of INPUTS) window.removeEventListener(name, touched, passive);
      window.removeEventListener("pointermove", moved, passive);
      window.removeEventListener("scroll", measure, passive);
      document.removeEventListener("click", clicked, passive);
      document.removeEventListener("auxclick", clicked, passive);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leaving);
    };
  }, [pathname]);
  return null;
}
