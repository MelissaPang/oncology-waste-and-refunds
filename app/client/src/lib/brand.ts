/**
 * Brand palette — TS mirror of the 5 brand stops defined in index.css
 * (--brand-1 .. --brand-5), for charting libs that need real hex strings.
 * Keep in sync with index.css.
 */
export const BRAND_PALETTE = [
  '#0B5563', // brand-1 — deep teal (primary)
  '#3B8C99', // brand-2 — mid teal
  '#8FC9CF', // brand-3 — pale teal
  '#F2B134', // brand-4 — amber (expiring)
  '#D9534F', // brand-5 — alert red (Vantage / denied / at risk)
] as const;
