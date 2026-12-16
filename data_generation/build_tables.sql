-- Horizon Oncology — raw + gold tables (no SDP: simple CTAS chain on a SQL warehouse)
-- Schema: solution_builder.demo_oncology_waste_refunds_1376bb   NOW = 2026-12-16

CREATE OR REPLACE TABLE raw_clinics COMMENT 'Admin reference: Horizon Community Oncology Network clinics with in-clinic pharmacies' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/clinics/', format => 'csv', header => true, inferColumnTypes => true);

CREATE OR REPLACE TABLE raw_suppliers COMMENT 'Admin reference: drug suppliers / wholesalers that receive refund (credit) claims' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/suppliers/', format => 'csv', header => true, inferColumnTypes => true);

CREATE OR REPLACE TABLE raw_drugs COMMENT 'Admin reference: oncology drugs (NDC), acquisition unit cost and primary supplier' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/drugs/', format => 'csv', header => true, inferColumnTypes => true, schemaHints => 'ndc STRING');

CREATE OR REPLACE TABLE raw_refund_policies COMMENT 'Admin reference: supplier returns & credit policies (filing window, credit %, partial-vial eligibility). Vantage rev.4 effective 2026-09-01 cut the filing window from 90 to 30 days and made partial-vial waste non-creditable. policy_document = PDF file name in the documents volume.' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/refund_policies/', format => 'csv', header => true, inferColumnTypes => true, schemaHints => 'effective_date DATE, end_date DATE');

CREATE OR REPLACE TABLE raw_inventory_lots COMMENT 'Current on-hand inventory lots per clinic pharmacy (from the pharmacy inventory system)' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/inventory_lots/', format => 'csv', header => true, inferColumnTypes => true, schemaHints => 'ndc STRING, lot_number STRING, expiration_date DATE, received_date DATE');

CREATE OR REPLACE TABLE raw_dispense_usage COMMENT 'Weekly dispensed units per clinic and drug, last 26 weeks — drives projected demand' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/dispense_usage/', format => 'csv', header => true, inferColumnTypes => true, schemaHints => 'ndc STRING, week_start DATE');

CREATE OR REPLACE TABLE raw_wastage_events COMMENT 'Expired / wasted drug log entries (the "Log expired / wasted drug" form) — historically captured in SharePoint lists and spreadsheets' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/wastage_events/', format => 'csv', header => true, inferColumnTypes => true,
  schemaHints => 'ndc STRING, lot_number STRING, expiration_date DATE, discovered_date DATE, logged_date DATE, wastage_date DATE, approved_date DATE, quantity DOUBLE, unit_cost_usd DOUBLE, approved_by STRING');

CREATE OR REPLACE TABLE raw_refund_claims COMMENT 'Supplier refund / credit claims: Draft → Submitted → Approved → Credited / Denied' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/refund_claims/', format => 'csv', header => true, inferColumnTypes => true,
  schemaHints => 'ndc STRING, created_date DATE, submitted_date DATE, approved_date DATE, credited_date DATE, denied_date DATE, denial_reason STRING, credited_amount_usd DOUBLE');

CREATE OR REPLACE TABLE raw_transfer_requests COMMENT 'Inter-clinic transfer requests of near-expiry stock (history)' AS
SELECT * FROM read_files('/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/raw_data/transfer_requests/', format => 'csv', header => true, inferColumnTypes => true,
  schemaHints => 'ndc STRING, lot_number STRING, requested_date DATE, received_date DATE');

-- ── GOLD ────────────────────────────────────────────────────────────────────

CREATE OR REPLACE TABLE gold_wastage (
  wastage_id COMMENT 'Wastage log id (WL-NNNNNN)',
  clinic_id COMMENT 'Clinic id', clinic_name COMMENT 'Clinic name', region COMMENT 'Network region',
  ndc COMMENT 'National Drug Code', drug_name COMMENT 'Brand name', generic_name COMMENT 'Generic name', drug_form COMMENT 'infusion or oral',
  supplier_id COMMENT 'Supplier id', supplier_name COMMENT 'Supplier / wholesaler that sold the drug',
  lot_number COMMENT 'Lot number (NULL = incomplete log)', expiration_date COMMENT 'Lot expiration date',
  quantity COMMENT 'Units wasted (fraction of a vial for partial-vial waste)', unit_cost_usd COMMENT 'Unit acquisition cost (NULL = incomplete log)',
  wastage_cost_usd COMMENT 'Wastage cost in USD',
  reason COMMENT 'expired, partial_vial_waste, damaged, recall',
  wastage_date COMMENT 'Date the waste occurred (expiration date for expired product)', wastage_month COMMENT 'Month of wastage_date',
  discovered_date, logged_date COMMENT 'Date the log entry was recorded',
  days_expiry_to_log COMMENT 'Days between expiration and logging (expired only)', is_late_log COMMENT 'TRUE if expired drug logged > 14 days after expiration',
  is_incomplete COMMENT 'TRUE if lot number or unit cost is missing',
  logged_by, logged_by_role, notes, photo_attached,
  log_status COMMENT 'pending_review, approved, rejected', approved_by, approved_date,
  source_system COMMENT 'sharepoint_list, spreadsheet, pharmacy_system',
  policy_id COMMENT 'Supplier refund policy revision applicable to this event', filing_window_days,
  filing_deadline COMMENT 'Last day a claim can be filed under the applicable supplier policy',
  is_claimable COMMENT 'TRUE if the supplier policy allows a credit for this event',
  claimable_amount_usd COMMENT 'Credit expected if claimed on time under policy',
  claim_id, claim_status COMMENT 'Draft, Submitted, Approved, Credited, Denied, or No claim',
  claim_amount_usd, credited_amount_usd, denial_reason
) COMMENT 'Gold: one row per wasted-drug log, enriched with clinic, drug, supplier, applicable refund policy and claim outcome' AS
WITH w AS (
  SELECT e.*, d.drug_name, d.generic_name, d.drug_form, d.primary_supplier_id AS supplier_id
  FROM raw_wastage_events e JOIN raw_drugs d USING (ndc)
), wp AS (
  SELECT w.*, p.policy_id, p.filing_window_days, p.credit_pct_unopened_expired, p.partial_vial_creditable,
         p.partial_vial_credit_pct, p.damaged_creditable, p.recall_credit_pct
  FROM w JOIN raw_refund_policies p
    ON p.supplier_id = w.supplier_id
   AND (CASE WHEN w.reason = 'expired' THEN w.expiration_date ELSE w.wastage_date END) >= p.effective_date
   AND (CASE WHEN w.reason = 'expired' THEN w.expiration_date ELSE w.wastage_date END) <= coalesce(p.end_date, DATE'2099-12-31')
)
SELECT wp.wastage_id, wp.clinic_id, c.clinic_name, c.region, wp.ndc, wp.drug_name, wp.generic_name, wp.drug_form,
       wp.supplier_id, s.supplier_name, wp.lot_number, wp.expiration_date, wp.quantity, wp.unit_cost_usd, wp.wastage_cost_usd,
       wp.reason, wp.wastage_date, date_trunc('MONTH', wp.wastage_date)::date,
       wp.discovered_date, wp.logged_date,
       CASE WHEN wp.reason = 'expired' THEN datediff(wp.logged_date, wp.expiration_date) END,
       wp.reason = 'expired' AND datediff(wp.logged_date, wp.expiration_date) > 14,
       wp.lot_number IS NULL OR wp.unit_cost_usd IS NULL,
       wp.logged_by, wp.logged_by_role, wp.notes, wp.photo_attached, wp.log_status, wp.approved_by, wp.approved_date, wp.source_system,
       wp.policy_id, wp.filing_window_days,
       date_add(CASE WHEN wp.reason = 'expired' THEN wp.expiration_date ELSE wp.wastage_date END, wp.filing_window_days),
       CASE wp.reason WHEN 'expired' THEN true WHEN 'recall' THEN true
                      WHEN 'partial_vial_waste' THEN wp.partial_vial_creditable ELSE wp.damaged_creditable END,
       round(wp.wastage_cost_usd * CASE wp.reason WHEN 'expired' THEN wp.credit_pct_unopened_expired WHEN 'recall' THEN wp.recall_credit_pct
             WHEN 'partial_vial_waste' THEN IF(wp.partial_vial_creditable, wp.partial_vial_credit_pct, 0)
             ELSE IF(wp.damaged_creditable, 100, 0) END / 100, 2),
       rc.claim_id, coalesce(rc.status, 'No claim'), rc.claim_amount_usd, coalesce(rc.credited_amount_usd, 0), rc.denial_reason
FROM wp
JOIN raw_clinics c USING (clinic_id)
JOIN raw_suppliers s ON s.supplier_id = wp.supplier_id
LEFT JOIN raw_refund_claims rc ON rc.wastage_id = wp.wastage_id;

CREATE OR REPLACE TABLE gold_refund_claims (
  claim_id COMMENT 'Refund claim id (RC-NNNNNN)', wastage_id COMMENT 'Wastage log the claim refers to',
  supplier_id, supplier_name COMMENT 'Supplier the claim is filed with', clinic_id, clinic_name, region,
  ndc, drug_name, reason COMMENT 'Wastage reason', lot_number, expiration_date,
  claim_amount_usd COMMENT 'Credit requested', credited_amount_usd COMMENT 'Credit received (0 unless Credited)',
  status COMMENT 'Draft, Submitted, Approved, Credited, Denied', status_order COMMENT '1 Draft … 5 Denied (for sorting)',
  is_outstanding COMMENT 'TRUE if Submitted or Approved (awaiting credit)',
  created_date, submitted_date, approved_date, credited_date, denied_date, denial_reason,
  claim_month COMMENT 'Month the claim was created',
  filed_days_after_expiry COMMENT 'Days between lot expiration and claim submission',
  days_to_credit COMMENT 'Days from submission to credit (Credited only)',
  days_open COMMENT 'Days since submission for open claims (as of 2026-12-16)',
  policy_id COMMENT 'Policy revision applied', policy_revision, filing_window_days, created_by
) COMMENT 'Gold: refund claims tracker with supplier, clinic, drug and policy context' AS
SELECT rc.claim_id, rc.wastage_id, rc.supplier_id, s.supplier_name, rc.clinic_id, c.clinic_name, c.region, rc.ndc, d.drug_name,
       e.reason, e.lot_number, e.expiration_date, rc.claim_amount_usd, coalesce(rc.credited_amount_usd, 0), rc.status,
       CASE rc.status WHEN 'Draft' THEN 1 WHEN 'Submitted' THEN 2 WHEN 'Approved' THEN 3 WHEN 'Credited' THEN 4 ELSE 5 END,
       rc.status IN ('Submitted', 'Approved'),
       rc.created_date, rc.submitted_date, rc.approved_date, rc.credited_date, rc.denied_date, rc.denial_reason,
       date_trunc('MONTH', rc.created_date)::date,
       datediff(rc.submitted_date, e.expiration_date),
       datediff(rc.credited_date, rc.submitted_date),
       CASE WHEN rc.status IN ('Submitted', 'Approved') THEN datediff(DATE'2026-12-16', rc.submitted_date) END,
       rc.policy_id, p.revision, p.filing_window_days, rc.created_by
FROM raw_refund_claims rc
JOIN raw_wastage_events e USING (wastage_id)
JOIN raw_suppliers s ON s.supplier_id = rc.supplier_id
JOIN raw_clinics c ON c.clinic_id = rc.clinic_id
JOIN raw_drugs d ON d.ndc = rc.ndc
JOIN raw_refund_policies p ON p.policy_id = rc.policy_id;

CREATE OR REPLACE TABLE gold_inventory_expiry (
  lot_record_id, clinic_id, clinic_name, region, ndc, drug_name, generic_name, drug_form,
  supplier_id, supplier_name, lot_number, expiration_date, quantity_on_hand, unit_cost_usd,
  value_at_risk_usd COMMENT 'quantity_on_hand × unit_cost_usd',
  days_to_expiry COMMENT 'Days from 2026-12-16 to expiration',
  expiry_bucket COMMENT '0-30, 31-60, 61-90, 90+ days',
  avg_weekly_usage COMMENT 'Holding clinic average weekly dispensed units of this drug (last 12 weeks)',
  projected_use_before_expiry COMMENT 'Units of this lot expected to be dispensed before expiration (first-expiry-first-out)',
  surplus_units COMMENT 'Units expected to expire unused at the holding clinic',
  surplus_value_usd COMMENT 'Value expected to expire unused — candidate for transfer'
) COMMENT 'Gold: current inventory lots with days to expiry, 30/60/90 buckets and projected surplus (Expiring Soon)' AS
WITH u AS (
  SELECT clinic_id, ndc, avg(units_dispensed) AS avg_weekly_usage
  FROM raw_dispense_usage WHERE week_start >= DATE'2026-12-16' - INTERVAL 84 DAYS GROUP BY ALL
), l AS (
  SELECT i.*, datediff(i.expiration_date, DATE'2026-12-16') AS days_to_expiry, coalesce(u.avg_weekly_usage, 0) AS avg_weekly_usage,
         coalesce(sum(i.quantity_on_hand) OVER (PARTITION BY i.clinic_id, i.ndc ORDER BY i.expiration_date, i.lot_record_id
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS earlier_qty
  FROM raw_inventory_lots i LEFT JOIN u USING (clinic_id, ndc)
), p AS (
  SELECT *, least(quantity_on_hand, greatest(0, avg_weekly_usage * days_to_expiry / 7.0 - earlier_qty)) AS projected_use
  FROM l
)
SELECT p.lot_record_id, p.clinic_id, c.clinic_name, c.region, p.ndc, d.drug_name, d.generic_name, d.drug_form, p.supplier_id, s.supplier_name,
       p.lot_number, p.expiration_date, p.quantity_on_hand, p.unit_cost_usd, round(p.quantity_on_hand * p.unit_cost_usd, 2),
       p.days_to_expiry,
       CASE WHEN p.days_to_expiry <= 30 THEN '0-30' WHEN p.days_to_expiry <= 60 THEN '31-60' WHEN p.days_to_expiry <= 90 THEN '61-90' ELSE '90+' END,
       round(p.avg_weekly_usage, 2), round(p.projected_use, 1),
       CAST(floor(p.quantity_on_hand - p.projected_use) AS INT),
       round(floor(p.quantity_on_hand - p.projected_use) * p.unit_cost_usd, 2)
FROM p JOIN raw_clinics c USING (clinic_id) JOIN raw_drugs d USING (ndc) JOIN raw_suppliers s ON s.supplier_id = p.supplier_id;

CREATE OR REPLACE TABLE gold_transfer_candidates (
  priority_rank COMMENT '1 = transfer first (highest surplus value, soonest expiry)',
  lot_record_id, ndc, drug_name, lot_number, expiration_date, days_to_expiry, expiry_bucket,
  from_clinic_id, from_clinic_name COMMENT 'Clinic holding surplus near-expiry stock',
  to_clinic_id, to_clinic_name COMMENT 'Suggested destination clinic with demand for this drug',
  to_clinic_avg_weekly_usage COMMENT 'Destination weekly usage of the drug',
  surplus_units, transfer_units COMMENT 'Units the destination can use before expiry', unit_cost_usd,
  transfer_value_usd COMMENT 'Value saved by transferring (transfer_units × unit cost)'
) COMMENT 'Gold: recommended inter-clinic transfers for lots expiring within 90 days that the holding clinic will not use in time' AS
WITH s AS (SELECT * FROM gold_inventory_expiry WHERE days_to_expiry <= 90 AND surplus_units > 0),
cap AS (
  SELECT u.clinic_id, u.ndc, u.avg_weekly_usage, coalesce(oh.on_hand, 0) AS on_hand
  FROM (SELECT clinic_id, ndc, avg(units_dispensed) AS avg_weekly_usage FROM raw_dispense_usage
        WHERE week_start >= DATE'2026-12-16' - INTERVAL 84 DAYS GROUP BY ALL) u
  LEFT JOIN (SELECT clinic_id, ndc, sum(quantity_on_hand) AS on_hand FROM raw_inventory_lots
             WHERE expiration_date <= DATE'2026-12-16' + INTERVAL 120 DAYS GROUP BY ALL) oh USING (clinic_id, ndc)
),
m AS (
  SELECT s.*, cap.clinic_id AS to_clinic_id, cap.avg_weekly_usage AS to_usage,
         CAST(least(s.surplus_units, floor(greatest(0, cap.avg_weekly_usage * s.days_to_expiry / 7.0 - cap.on_hand * 0.5))) AS INT) AS transfer_units,
         row_number() OVER (PARTITION BY s.lot_record_id ORDER BY cap.avg_weekly_usage * s.days_to_expiry / 7.0 - cap.on_hand * 0.5 DESC) AS rn
  FROM s JOIN cap ON cap.ndc = s.ndc AND cap.clinic_id <> s.clinic_id
)
SELECT CAST(row_number() OVER (ORDER BY m.transfer_units * m.unit_cost_usd DESC, m.days_to_expiry) AS INT),
       m.lot_record_id, m.ndc, m.drug_name, m.lot_number, m.expiration_date, m.days_to_expiry, m.expiry_bucket,
       m.clinic_id, m.clinic_name, m.to_clinic_id, c.clinic_name, round(m.to_usage, 2),
       m.surplus_units, m.transfer_units, m.unit_cost_usd, round(m.transfer_units * m.unit_cost_usd, 2)
FROM m JOIN raw_clinics c ON c.clinic_id = m.to_clinic_id
WHERE m.rn = 1 AND m.transfer_units > 0;

CREATE OR REPLACE TABLE gold_supplier_performance (
  supplier_id, supplier_name, month COMMENT 'Wastage month',
  wastage_usd COMMENT 'Wastage cost of drugs sourced from this supplier',
  claimable_usd COMMENT 'Credit available under supplier policy if claimed on time',
  claimed_usd COMMENT 'Claim amount filed', credited_usd COMMENT 'Credit received',
  denied_usd COMMENT 'Claim amount denied', missed_usd COMMENT 'Claimable credit never claimed',
  outstanding_usd COMMENT 'Claims Submitted/Approved awaiting credit',
  claim_count, denial_count,
  avg_days_to_credit COMMENT 'Average days submission → credit for credited claims'
) COMMENT 'Gold: supplier × month refund performance (recovery = credited / claimable) for vendor negotiations' AS
SELECT w.supplier_id, w.supplier_name, w.wastage_month,
       round(sum(w.wastage_cost_usd), 2),
       round(sum(w.claimable_amount_usd), 2),
       round(sum(coalesce(w.claim_amount_usd, 0)), 2),
       round(sum(w.credited_amount_usd), 2),
       round(sum(IF(w.claim_status = 'Denied', w.claim_amount_usd, 0)), 2),
       round(sum(IF(w.claim_status = 'No claim' AND w.is_claimable, w.claimable_amount_usd, 0)), 2),
       round(sum(IF(w.claim_status IN ('Submitted', 'Approved'), w.claim_amount_usd, 0)), 2),
       count(w.claim_id), count_if(w.claim_status = 'Denied'),
       round(avg(rc.days_to_credit), 1)
FROM gold_wastage w LEFT JOIN gold_refund_claims rc USING (claim_id)
GROUP BY ALL;
