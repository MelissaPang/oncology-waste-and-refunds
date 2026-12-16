-- Monthly wastage $ by supplier (Horizon Oncology) — the October build-up and
-- the November ≈ $269K peak, driven by Vantage-sourced Keytruda / Opdivo /
-- Darzalex lots at Riverside + Lakeview. One row per month, one column per
-- supplier (wide shape so the stacked bar gets one series per supplier).
-- Tables are referenced via IDENTIFIER(:catalog || '.' || :schema || '.t');
-- :catalog/:schema are bound at runtime from config/app.json data.*.
-- @param catalog STRING = solution_builder
-- @param schema STRING = demo_oncology_waste_refunds_1376bb
SELECT
  date_format(wastage_month, 'yyyy-MM') AS month,
  CAST(ROUND(SUM(CASE WHEN supplier_id = 'SUP-03' THEN wastage_cost_usd ELSE 0 END), 0) AS DOUBLE) AS vantage,
  CAST(ROUND(SUM(CASE WHEN supplier_id = 'SUP-01' THEN wastage_cost_usd ELSE 0 END), 0) AS DOUBLE) AS meridian,
  CAST(ROUND(SUM(CASE WHEN supplier_id = 'SUP-02' THEN wastage_cost_usd ELSE 0 END), 0) AS DOUBLE) AS oncosource,
  CAST(ROUND(SUM(CASE WHEN supplier_id = 'SUP-04' THEN wastage_cost_usd ELSE 0 END), 0) AS DOUBLE) AS keystone,
  CAST(ROUND(SUM(CASE WHEN supplier_id = 'SUP-05' THEN wastage_cost_usd ELSE 0 END), 0) AS DOUBLE) AS northstar,
  CAST(ROUND(SUM(wastage_cost_usd), 0) AS DOUBLE) AS total_usd
FROM IDENTIFIER(:catalog || '.' || :schema || '.gold_wastage')
GROUP BY wastage_month
ORDER BY wastage_month
