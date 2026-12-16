import type { NextConfig } from "next";

// Sent with every page. The policy is limited to rules the site already follows: no other site may
// frame these pages (clickjacking), no <base> or plugin injection, and forms only post back here.
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Pages only. This is what Next.js sends for them anyway plus "no-transform", which stops Cloudflare from
        // adding its Web Analytics script to every page. The site has its own analytics, and a visitor's
        // blocker stopping that script shows up as an error on the page.
        source: "/((?!_next/|api/|assets/|.*\\..*).*)",
        headers: [{ key: "Cache-Control", value: "private, no-cache, no-store, max-age=0, must-revalidate, no-transform" }],
      },
    ];
  },
  // Jekyll served every page with a trailing slash (/blog/, /posts/<slug>/); keep those URLs stable.
  trailingSlash: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: new URL(process.env.MEDIA_PUBLIC_URL || "https://media.rpisani.dev").hostname }],
    // Uploaded files never change; a new upload gets a new address.
    minimumCacheTTL: 31536000,
  },
  serverExternalPackages: ["@electric-sql/pglite"],
  async redirects() {
    return [
      { source: "/resume", destination: "/assets/files/Roman_Pisani_resume.pdf", permanent: false },
      { source: "/blog/index.html", destination: "/blog/", permanent: true },
    ];
  },
};

export default nextConfig;
