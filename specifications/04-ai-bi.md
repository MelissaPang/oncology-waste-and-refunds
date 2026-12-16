# AI/BI — Dashboard + Genie Agent (with documents)

Tables, IDs and numbers are defined in `01-lakeflow.md`. Talk-track only (nothing to build): Lakeflow Connect, Unity Catalog, Genie One, Genie Code.

---

## A. Genie Agent — `Horizon Oncology Waste & Refunds Agent_1376bb`

Skill: `databricks-genie-agents`. Documents attach recipe: `DEMO_SKILL_DIR/references/blocks/capabilities/unstructured-documents.md` → "How to build it" (wait for volume index `SUCCEEDED`, test in Agent mode).

**Tables**: `gold_wastage`, `gold_refund_claims`, `gold_inventory_expiry`, `gold_transfer_candidates`, `gold_supplier_performance`, `raw_refund_policies`, `raw_clinics`, `raw_drugs`, `raw_suppliers`.
**Volume**: `/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/oncology_documents_1376bb` — description: supplier returns & credit policies, Horizon SOPs, Q3 supplier review; use for WHY / policy / procedure questions, cite the file; key doc `Vantage_Returns_Credit_Policy_rev4.pdf`.

**Description**: Horizon's oncology drug wastage spiked to ~$312K in the 4 weeks ending ~3 weeks ago (≈3× baseline), led by expired Keytruda/Opdivo/Darzalex at Riverside and Lakeview, while Vantage Oncology Wholesale refund recovery fell to ~21%. Ask about near-expiry transfers, late wastage logs, claim status, and why claims are denied.

**Text instructions** (story context first):
- You support Maya Patel, Pharmacy Operations Manager. Numbers come from tables; policy/procedure/"why" questions come from the documents — cite the file name.
- Recovery rate = SUM(credited_amount_usd) / SUM(claim_amount_usd for claimable events incl. missed). Outstanding = status IN (Submitted, Approved).
- Expiring windows: days_to_expiry ≤30 / ≤60 / ≤90 (cumulative) from gold_inventory_expiry.
- Transfer priority: gold_transfer_candidates ordered by priority_rank.
- Late log = days_expiry_to_log > 14. Baselines: ~$105K/month wastage, ~68% recovery.

**Sample questions (chips, arc order)**:
1. How much inventory expires in the next 30, 60 and 90 days by clinic?
2. Which near-expiry drugs should we transfer first, and to which clinic?
3. Which clinics log expired drugs late, and how many logs are pending review?
4. What is the refund recovery rate by supplier since September?
5. Why are so many Vantage claims being denied? *(Agent mode — docs)*
6. Which open wastage logs will miss a supplier filing window in the next 7 days?
7. What are the top 10 wasted drugs by dollars this year?

**Curated SQL** (example_question_sqls): Q2 (transfer candidates), Q4 (recovery by supplier pre/post 2026-09-01), Q6 (claimable logs with no submitted claim and `filing_deadline` between NOW and NOW+7).

**Validation (passed 2026-12-16)**: Q2 → Darzalex Lakeview→Brookhaven, Keytruda Riverside→Northgate top the list, ~$210K total. Q4 (Agent mode) → Vantage 78% → 0% since Sep 1, others 62–91%. Recovery = credited ÷ (credited + denied + never-claimed). Q5 (Agent mode) → cites rev. 4: 30-day window effective 2026-09-01, partial vials not eligible, plus late logging at Riverside/Lakeview. Record `genie_space_id`, `documents_volume`.

---

## B. Dashboard — `Horizon Oncology Drug Waste & Refunds_1376bb`

Skill: `databricks-aibi-dashboards` (test every dataset SQL first). Save as `PROJECT/dashboard/dashboard.json`. Layout reference: `DEMO_SKILL_DIR/references/example-luxebeauty-simple/dashboard/dashboard.json` (shape only).

**Theme**: light canvas `#F5F7FB`, white widgets, no borders. Palette `["#0B3C5D","#328CC1","#6FB7B7","#F2B134","#D9534F"]`. Semantic pins: Riverside/Lakeview / Vantage / Denied → `#D9534F`; Credited → `#6FB7B7`; others `#328CC1`. Expiry buckets: 0-30 `#D9534F`, 31-60 `#F2B134`, 61-90 `#328CC1`.

**Global filters**: Clinic, Drug, Supplier (where columns exist), Date range on wastage/claim dates.

### Page 1 — Expiring Soon
- Markdown header: what's at risk, where, what to do (transfer first).
- KPIs: $ expiring ≤30d, ≤60d, ≤90d; transferable $ (gold_transfer_candidates).
- Stacked bar: $ at risk by clinic × expiry bucket (Riverside & Lakeview tallest).
- Bar: $ at risk by drug (top 10).
- Table "Transfer to another clinic": priority_rank, drug, NDC, lot, expiration, from clinic, suggested to-clinic, units, value.
- Table: all lots ≤90d with clinic, drug, NDC, lot, expiration, qty, unit cost, $ at risk, days_to_expiry.

### Page 2 — Wastage Log Review
- KPIs: wastage $ last 30 days, logs pending review, incomplete logs, avg days expiry→log.
- Line/bar: weekly wastage $ (12 months) colored late-clinic vs others — spike peaks ~4 weeks ago, decays.
- Bar: avg days expiry→log by clinic (Riverside/Lakeview ~24 in red).
- Bar: wastage $ by reason.
- Table: review queue — pending_review or incomplete logs (clinic, drug, lot, expiration, qty, cost, reason, logged_by, logged_date, flags).

### Page 3 — Refund Claims
- KPIs: claimed $, credited $, outstanding $, denied + missed $ (last quarter), recovery rate.
- Bar: claims by status (Draft → Submitted → Approved → Credited / Denied) count + $.
- Grouped bar: claim vs credited $ by supplier.
- Line: monthly recovery rate — Vantage vs others (Vantage drop after 2026-09).
- Bar: denial reasons for Vantage.
- Table: open claims (claim_id, supplier, clinic, drug, amount, status, submitted date, days open).

### Page 4 — Leadership Analytics
- Bar: wastage $ by month (stacked by supplier).
- Bar: wastage $ by clinic; top wasted drugs ($).
- Table: supplier scorecard — wastage $, claimed, credited, recovery %, avg days to credit, denials.
- Counter: avg days to credit; recovery rate.

**Validation**: every dataset returns rows; spike visible on Page 2; Vantage stands out on Page 3. Record `dashboard_id`.
