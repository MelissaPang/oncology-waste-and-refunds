-- Refund recovery rate by supplier, before vs since 2026-09-01 (Vantage
-- policy rev. 4). Recovery = credited ÷ (credited + denied + never claimed),
-- by wastage month, December excluded (claims still open). Vantage ≈ 78% → 0%.
-- @param catalog STRING = solution_builder
-- @param schema STRING = demo_oncology_waste_refunds_1376bb
SELECT
  supplier_name,
  CAST(ROUND(100 * SUM(CASE WHEN month < DATE'2026-09-01' THEN credited_usd ELSE 0 END)
       / NULLIF(SUM(CASE WHEN month < DATE'2026-09-01' THEN credited_usd + denied_usd + missed_usd ELSE 0 END), 0), 1) AS DOUBLE) AS before_sep_pct,
  CAST(ROUND(100 * SUM(CASE WHEN month >= DATE'2026-09-01' THEN credited_usd ELSE 0 END)
       / NULLIF(SUM(CASE WHEN month >= DATE'2026-09-01' THEN credited_usd + denied_usd + missed_usd ELSE 0 END), 0), 1) AS DOUBLE) AS since_sep_pct,
  CAST(ROUND(SUM(CASE WHEN month >= DATE'2026-09-01' THEN denied_usd + missed_usd ELSE 0 END), 0) AS DOUBLE) AS lost_since_sep_usd
FROM IDENTIFIER(:catalog || '.' || :schema || '.gold_supplier_performance')
WHERE month < DATE'2026-12-01'
GROUP BY supplier_name
ORDER BY since_sep_pct ASC
