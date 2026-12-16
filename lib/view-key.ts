/** True for the random id components/Analytics.tsx gives each page view. */
export function isViewKey(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9-]{16,40}$/.test(v);
}
