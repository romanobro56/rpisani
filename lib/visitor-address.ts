import { BlockList, isIP, isIPv4 } from "node:net";

// The site sits behind Cloudflare, so the address and location Vercel reports can be Cloudflare's
// rather than the visitor's. Cloudflare passes the real ones along in its own headers, which are
// only believed when the request really came through Cloudflare: anyone could send them otherwise.

// https://www.cloudflare.com/ips/
const CLOUDFLARE = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
  "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22", "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32",
  "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];

const ranges = new BlockList();
for (const range of CLOUDFLARE) {
  const [net, bits] = range.split("/");
  ranges.addSubnet(net, Number(bits), isIPv4(net) ? "ipv4" : "ipv6");
}

export type VisitorAddress = { ip: string; country: string | null; region: string | null; city: string | null };

const clean = (v: string | null, max: number) => v?.trim().slice(0, max) || null;

/** Vercel percent-encodes place names, e.g. "S%C3%A3o%20Paulo". */
function decode(v: string | null): string | null {
  if (!v) return null;
  try {
    return clean(decodeURIComponent(v), 80);
  } catch {
    return clean(v, 80);
  }
}

/** Where a page view came from. `connecting` is the address Vercel saw. */
export function visitorAddress(h: Headers, connecting: string): VisitorAddress {
  const claimed = h.get("cf-connecting-ip")?.trim() ?? "";
  const viaCloudflare =
    isIP(claimed) !== 0 &&
    (claimed === connecting || (isIP(connecting) !== 0 && ranges.check(connecting, isIPv4(connecting) ? "ipv4" : "ipv6")));
  if (viaCloudflare) {
    const country = clean(h.get("cf-ipcountry"), 2);
    return {
      ip: claimed,
      country: country === "XX" || country === "T1" ? null : country, // unknown, and the Tor network
      // Sent only if "Add visitor location headers" is on in Cloudflare (Rules → Settings → Managed Transforms).
      region: clean(h.get("cf-region-code"), 10),
      city: clean(h.get("cf-ipcity"), 80),
    };
  }
  return {
    ip: connecting,
    country: clean(h.get("x-vercel-ip-country"), 2),
    region: decode(h.get("x-vercel-ip-country-region")),
    city: decode(h.get("x-vercel-ip-city")),
  };
}
