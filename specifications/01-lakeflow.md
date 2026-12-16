# Lakeflow — Data Generation + Small Transformation Chain + Documents

> **Simple-demo contract.** No SDP. One self-contained, idempotent Python script (serverless / databricks-connect) generates the raw tables, then a few `spark.sql` CTAS statements build the `gold_*` tables the dashboard + Genie read. A second step generates the policy PDFs and uploads them to a dedicated documents volume. Talking track: *"in production Lakeflow Connect lands the pharmacy system, wholesaler feeds and the SharePoint lists here."*

Location: `solution_builder.demo_oncology_waste_refunds_1376bb`. Every table + column carries a COMMENT (Genie reads them). Tag every table `solution_builder` (see system prompt).

Reference skeleton: `DEMO_SKILL_DIR/references/example-luxebeauty-simple/data_generation/generate_data.py` (shape only). Skill: `databricks-synthetic-data-gen`. Save script to `PROJECT/data_generation/generate_data.py`.

---

## Shared Context (defined once — all specs reference this)

**Company**: Horizon Community Oncology Network. **Persona**: Maya Patel, Pharmacy Operations Manager.

**Time anchors** (pinned for reproducibility): `NOW = 2026-12-16`, `STORY_START = NOW − 12 months` (2025-12-16). `SPIKE_PEAK = NOW − 4 weeks` (~2026-11-18), spike window weeks −7 → −2, decaying over the last 2 weeks. `POLICY_CHANGE_DATE = 2026-09-01` (Vantage rev. 4).

**Clinics (12)** — `clinic_id`, `clinic_name`, `city` (state), `region`:
`CL-01 Northgate` (Columbus OH, Central), `CL-02 Riverside` (Dayton OH, Central) **[late-logger]**, `CL-03 Lakeview` (Cleveland OH, North) **[late-logger]**, `CL-04 Summit Ridge` (Akron OH, North), `CL-05 Maple Grove` (Toledo OH, North), `CL-06 Cedar Point` (Sandusky OH, North), `CL-07 Brookhaven` (Cincinnati OH, South), `CL-08 Oak Hill` (Athens OH, South), `CL-09 Fairview` (Lexington KY, South), `CL-10 Pinecrest` (Fort Wayne IN, West), `CL-11 Willow Creek` (Indianapolis IN, West), `CL-12 Harbor View` (Erie PA, East). Include `lat`/`lng`.

**Suppliers (5)** — `supplier_id`, `supplier_name`, `supplier_type`:
`SUP-01 Meridian Specialty Wholesale` (wholesaler), `SUP-02 OncoSource Distribution` (wholesaler), `SUP-03 Vantage Oncology Wholesale` (wholesaler) **[policy-change supplier]**, `SUP-04 Keystone Biopharma Direct` (manufacturer direct), `SUP-05 NorthStar Specialty Pharmacy Supply` (wholesaler).

**Drugs (24)** — `ndc` (format `NNNNN-NNNN-NN`), `drug_name` (brand), `generic_name`, `drug_form` (`infusion` / `oral`), `package_description`, `unit_cost_usd` (per vial/unit-pack), `primary_supplier_id`, `therapeutic_class`. Must include (approx unit cost):
Keytruda (pembrolizumab 100mg vial, ~$5,800, SUP-03), Opdivo (nivolumab 240mg, ~$7,100, SUP-03), Darzalex (daratumumab 400mg, ~$7,600, SUP-03), Tecentriq (~$9,800, SUP-01), Herceptin (~$4,900, SUP-02), Avastin (~$3,100, SUP-02), Rituxan (~$4,300, SUP-01), Imfinzi (~$4,100, SUP-04), Enhertu (~$2,600, SUP-04), Kyprolis (~$2,400, SUP-01), Velcade (~$1,700, SUP-05), Alimta (~$3,400, SUP-02), Abraxane (~$1,450, SUP-05), Yervoy (~$16,500, SUP-04), Carboplatin (~$40, SUP-05), Paclitaxel (~$60, SUP-05), Gemcitabine (~$55, SUP-02), Oxaliplatin (~$90, SUP-01); orals: Imbruvica (~$15,900/bottle, SUP-04), Ibrance (~$14,800, SUP-01), Revlimid (~$19,700, SUP-03), Xtandi (~$13,400, SUP-02), Tagrisso (~$17,200, SUP-05), Lynparza (~$15,300, SUP-04).

**Late-logging clinics**: CL-02 Riverside, CL-03 Lakeview — `days_expiry_to_log` ~24 days avg (σ ~8) vs ~4 days (σ ~2) elsewhere.

**Refund policies (5 rows, one per supplier, current revision)** — `supplier_id`, `policy_id`, `revision`, `effective_date`, `filing_window_days`, `credit_pct_unopened_expired`, `partial_vial_creditable` (bool), `damaged_creditable`, `recall_credit_pct`, `policy_document` (PDF filename — must match the volume).
| Supplier | Policy | Rev | Effective | Window | Credit % | Partial vial |
|---|---|---|---|---|---|---|
| SUP-01 Meridian | RCP-MER-2026 | 2 | 2026-01-01 | 120 | 100 | no |
| SUP-02 OncoSource | RCP-ONS-2025 | 3 | 2025-07-01 | 90 | 90 | no |
| SUP-03 Vantage | RCP-VAN-2026 | **4** | **2026-09-01** | **30** (was 90 under rev. 3) | 80 | **no** (was yes) |
| SUP-04 Keystone | RCP-KEY-2026 | 1 | 2026-03-15 | 180 | 100 | yes (50%) |
| SUP-05 NorthStar | RCP-NST-2025 | 2 | 2025-10-01 | 60 | 85 | no |
Recall: 100% credit for all suppliers regardless of window. Damaged: not creditable except Keystone (shipping damage within 5 days of receipt).

---

## A. Raw tables

- **`raw_clinics`** (12), **`raw_suppliers`** (5), **`raw_drugs`** (24), **`raw_refund_policies`** (5 current + 1 historical row for Vantage rev. 3, `is_current` flag) — reference data owned by Admin.
- **`raw_inventory_lots`** ~1,400 rows — current on-hand inventory: `lot_record_id`, `clinic_id`, `ndc`, `lot_number` (e.g. `KT4471A`), `expiration_date`, `quantity_on_hand`, `unit_cost_usd`, `received_date`, `supplier_id`. Expiration dates spread NOW+1d → NOW+24 months. Near-expiry slice shaped so $ expiring is **~$118K ≤30d, ~$247K ≤60d, ~$412K ≤90d** (cumulative), with Riverside + Lakeview holding ~45% of the ≤90d $.
- **`raw_dispense_usage`** — weekly dispensed units per (`clinic_id`, `ndc`, `week_start`) for the last 26 weeks. Drives projected demand. For the near-expiry lots at Riverside/Lakeview, the holding clinic's usage of that drug is low, while Northgate / Summit Ridge / Brookhaven have high usage of Keytruda / Darzalex / Opdivo (transfer destinations).
- **`raw_wastage_events`** ~2,600 rows over 12 months — the "Log expired/wasted drug" form: `wastage_id` (`WL-NNNNNN`), `clinic_id`, `ndc`, `lot_number`, `expiration_date`, `quantity`, `unit_cost_usd` (nullable — ~6% missing, mostly at late clinics), `wastage_cost_usd` (= qty × unit cost when known, else estimated from `raw_drugs`), `reason` (`expired` 62% / `partial_vial_waste` 24% / `damaged` 9% / `recall` 5%), `discovered_date`, `logged_date`, `logged_by` (staff name + role pharmacist / pharmacy_tech), `notes` (free text), `photo_attached` (bool), `log_status` (`pending_review` / `approved` / `rejected`), `approved_by`, `approved_date`, `source_system` (`sharepoint_list` / `spreadsheet` / `pharmacy_system`, mostly sharepoint/spreadsheet pre-catalyst).
  - **Baseline** ~$105K/month network wastage. **Spike**: weeks −7 → −2, peak 4-week window ~$312K, driven by expired Keytruda / Opdivo / Darzalex lots at Riverside + Lakeview (SUP-03 Vantage drugs). Decays the last 2 weeks back toward ~$130K/month pace. Trailing 12-month total ~$1.6M.
  - `logged_date − expiration_date`: late clinics ~24d, others ~4d (for `expired` reason).
  - ~40 rows `pending_review` in the last 3 weeks (Maya's queue), ~15 incomplete (missing lot_number or unit_cost).
- **`raw_refund_claims`** — one claim per claimable wastage event (expired / recall / Keystone partial-vial / Keystone damaged); some claimable events have **no claim** (missed — ~12% network, ~30% at late clinics). Columns: `claim_id` (`RC-NNNNNN`), `wastage_id`, `supplier_id`, `clinic_id`, `ndc`, `claim_amount_usd`, `credited_amount_usd`, `status` (`Draft` / `Submitted` / `Approved` / `Credited` / `Denied`), `created_date`, `submitted_date`, `approved_date`, `credited_date`, `denied_date`, `denial_reason` (`Filed outside return window` / `Partial-vial waste not eligible` / `Missing lot documentation` / `Product not purchased from supplier`), `days_to_credit`, `created_by`.
  - Status mix (recent months skew open): ~60% Credited, ~18% Denied, ~10% Approved, ~8% Submitted, ~4% Draft.
  - **Recovery rate** (credited $ / claimable $): network excl. Vantage ~68%; Vantage pre-2026-09-01 ~70%; **Vantage since 2026-09-01 ~21%** — denials dominated by `Filed outside return window` (late clinics' filings > 30d after expiry) and `Partial-vial waste not eligible`.
  - Avg days submitted→credited ~38 (Vantage ~61). Outstanding (Submitted+Approved) ~$96K. Denied + missed last quarter ~$148K.
- **`raw_transfer_requests`** ~180 historical — `transfer_id` (`TR-NNNNN`), `from_clinic_id`, `to_clinic_id`, `ndc`, `lot_number`, `quantity`, `value_usd`, `requested_by`, `requested_date`, `status` (`requested` / `in_transit` / `received` / `cancelled`), `received_date`. Few transfers at late clinics (they don't use the process).

## B. Gold tables (spark.sql CTAS)

- **`gold_wastage`** — `raw_wastage_events` joined to clinics, drugs, suppliers, policies + claim: clinic_name, region, drug_name, generic_name, drug_form, supplier_name, `wastage_month`, `days_expiry_to_log`, `is_late_log` (>14d), `is_incomplete` (missing lot or unit cost), `is_claimable` (by policy), `filing_deadline` (expiration_date + policy window at time of expiry), `claim_id`, `claim_status` (or `No claim`), `claim_amount_usd`, `credited_amount_usd`.
- **`gold_refund_claims`** — claims denormalized with clinic/supplier/drug names, `claim_month`, `is_outstanding`, `days_to_credit`, `filed_days_after_expiry`, `policy_revision_applied`.
- **`gold_inventory_expiry`** — current lots + `days_to_expiry`, `expiry_bucket` (`0-30` / `31-60` / `61-90` / `90+`), `value_at_risk_usd`, `avg_weekly_usage` (holding clinic, last 12 weeks), `projected_use_before_expiry`, `surplus_units` (max(0, on-hand − projected use)), `surplus_value_usd`.
- **`gold_transfer_candidates`** — for each lot with `days_to_expiry ≤ 90` and `surplus_units > 0`: best destination clinic (highest projected usage of that NDC with capacity to consume surplus before expiry), `transfer_units`, `transfer_value_usd`, `priority_rank` (by transfer_value desc, days_to_expiry asc). Total ~$186K.
- **`gold_supplier_performance`** — per supplier × month: wastage $, claimable $, claimed $, credited $, denied $, `recovery_rate`, `avg_days_to_credit`, `denial_count`.

## C. Documents (unstructured)

Skill: `databricks-unstructured-pdf-generation`. Generate locally, upload ONLY PDFs to managed volume `solution_builder.demo_oncology_waste_refunds_1376bb.oncology_documents_1376bb`. Source kept in `PROJECT/documents/`.

1. `Vantage_Returns_Credit_Policy_rev4.pdf` — **smoking gun**. RCP-VAN-2026 rev. 4, effective 2026-09-01. Opening section: *"Claims for expired product must be submitted within 30 calendar days of the expiration date (previously 90 days under rev. 3). Partial-vial waste is no longer eligible for credit. Credit: 80% of acquisition cost for unopened expired product. Recalled product: 100%."* Documentation required: lot number, NDC, expiration date, quantity, proof of purchase.
2. `Vantage_Returns_Credit_Policy_rev3.pdf` — prior rev (eff. 2025-01-01): 90-day window, partial vials 50% credit.
3. `Meridian_Returns_Credit_Policy.pdf` — 120 days, 100%.
4. `OncoSource_Returns_Credit_Policy.pdf` — 90 days, 90%.
5. `Keystone_Biopharma_Direct_Returns_Policy.pdf` — 180 days, 100%, partial vial 50%, shipping damage within 5 days.
6. `NorthStar_Returns_Credit_Policy.pdf` — 60 days, 85%.
7. `Horizon_SOP_Drug_Wastage_Logging.pdf` — SOP PHM-114: log within 2 business days of discovery, required fields (the form fields from the brief), photo for damaged, manager approval within 5 days, claim drafted same week.
8. `Horizon_SOP_Inter_Clinic_Transfer.pdf` — SOP PHM-121: lots ≤90 days to expiry with surplus must be offered for transfer; cold-chain requirements for biologics; transfer request approval by network ops.
9. `Q3_2026_Supplier_Performance_Review.pdf` — Maya's Q3 memo: Vantage recovery falling, notes "Vantage communicated rev. 4 via portal notice only on 2026-08-12; clinics not informed", recommends point-of-discovery logging.

## D. Validation (gate before dashboard/Genie)

- Monthly wastage from `gold_wastage`: peak 4-week window ~3 weeks ago ≈ 3× baseline; current week is NOT the peak.
- Riverside + Lakeview avg `days_expiry_to_log` ≈ 24 vs ≈ 4 others.
- Vantage recovery since 2026-09-01 ≈ 21%; others ≈ 68%; top Vantage denial reason = `Filed outside return window`.
- `gold_inventory_expiry` cumulative value ≤30/≤60/≤90 ≈ $118K / $247K / $412K; `gold_transfer_candidates` total ≈ $186K, top rows are Keytruda/Darzalex/Opdivo from Riverside/Lakeview.
- Every `raw_refund_policies.policy_document` exists in the volume; 9 PDFs uploaded.
- All gold tables `COUNT(*) > 0`.

## E. As built (2026-12-16) — these values supersede the targets above

Build: `data_generation/generate_data.py` (numpy/pandas, seed 5 → CSV on `/Volumes/.../raw_data/`) + `data_generation/build_tables.sql` run via `data_generation/run_sql.py` on the SQL warehouse (databricks-connect unavailable locally). Documents: `documents/make_html.py` → plutoprint PDFs → `oncology_documents_1376bb` (9 files).
- Wastage: ~$1.33M / 12 months, baseline ~$90K/month, Oct $179K (build-up), **Nov $269K peak**, decaying in Dec. 2,058 logs, 57 pending review, 193 incomplete.
- Days expiry→log: Riverside/Lakeview 23.5, others 3.6.
- Recovery (credited ÷ credited + denied + never-claimed, Dec excluded): others 77% before Sep → 62% since; **Vantage 78% → 0% since 2026-09-01** ($75K denied, $144K never claimed). Vantage denials: window $48K (10 claims), partial-vial $27K (24 claims).
- Inventory at risk ≤30/≤60/≤90: $135K / $318K / $550K; 7 transfer candidates worth $210K (Darzalex Lakeview→Brookhaven #1).
- Outstanding claims $115K; avg days to credit 38 (Vantage 65). Unclaimed logs with filing deadline in next 7 days: 8 / $55K.
