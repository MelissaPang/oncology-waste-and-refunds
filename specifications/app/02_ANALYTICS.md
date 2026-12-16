# Analytics (Finance / leadership, read-only)

- **Embedded AI/BI dashboard** `Horizon Oncology Drug Waste & Refunds_1376bb` (`dashboardId` from resources.json) — wastage $ by month, clinic, drug and supplier; refund recovery rate; avg days to credit; top wasted drugs; supplier scorecard.
- Above it, two live warehouse charts (Delta `gold_*`, SQL in `config/queries/`):
  1. **Monthly wastage $ by supplier** (`gold_wastage`, stacked bar, Vantage pinned red) — the Oct build-up and Nov ≈ $269K peak.
  2. **Recovery rate by supplier, before vs since 2026-09-01** (`gold_supplier_performance`; recovery = credited ÷ (credited + denied + missed), December excluded) — Vantage ≈ 78% → 0%.
- Link "Ask Genie One" note: same dashboard + Genie agent available to leadership in Genie One.
