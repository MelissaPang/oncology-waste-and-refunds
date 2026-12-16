# Data Model

## Two stores

- **Delta** (`solution_builder.demo_oncology_waste_refunds_1376bb`, tables from `01-lakeflow.md`) — analytical source of truth, read by the warehouse charts, Genie and the dashboard.
- **Lakebase Postgres** (`app.*`) — the operational system of record that replaces SharePoint: form submissions, approvals, claim status changes, transfers. Seeded from Delta at boot; reset button re-seeds.

## Lakebase schema

Chat state tables (`conversations`, `messages`, `feedback`) — keep from template.

| Table | Seed source | Key fields |
|---|---|---|
| `clinics` | `raw_clinics` | clinic_id, clinic_name, city, state, region |
| `suppliers` | `raw_suppliers` | supplier_id, supplier_name, supplier_type, claims_contact |
| `drugs` | `raw_drugs` | ndc, drug_name, generic_name, drug_form, package_description, unit_cost_usd, primary_supplier_id |
| `refund_policies` | `raw_refund_policies` | policy_id, supplier_id, revision, effective_date, end_date, filing_window_days, credit_pct_unopened_expired, partial_vial_creditable, partial_vial_credit_pct, damaged_creditable, recall_credit_pct, policy_document, is_current, **audit** |
| `inventory_lots` | `gold_inventory_expiry` | lot_record_id, clinic_id, ndc, lot_number, expiration_date, quantity_on_hand, unit_cost_usd, supplier_id, avg_weekly_usage, surplus_units (app recomputes days_to_expiry vs today = 2026-12-16 pinned `DEMO_TODAY`) |
| `transfer_candidates` | `gold_transfer_candidates` | priority_rank, lot_record_id, ndc, drug_name, lot_number, expiration_date, from_clinic_id, to_clinic_id, to_clinic_avg_weekly_usage, transfer_units, transfer_value_usd |
| `wastage_logs` | `gold_wastage` (all 2,058 rows) | wastage_id, clinic_id, ndc, lot_number, expiration_date, quantity, unit_cost_usd, wastage_cost_usd, reason, wastage_date, discovered_date, logged_date, logged_by, logged_by_role, notes, photo_filename, log_status, approved_by, approved_date, source_system, policy_id, filing_window_days, filing_deadline, is_claimable, claimable_amount_usd, claim_id, claim_status, **audit_trail** (JSONB append-only) |
| `refund_claims` | `gold_refund_claims` (1,190 rows) | claim_id, wastage_id, supplier_id, clinic_id, ndc, claim_amount_usd, credited_amount_usd, status, created/submitted/approved/credited/denied dates, denial_reason, policy_id, created_by, **audit_trail** (JSONB append-only), **supplier_emails** (JSONB append-only) |
| `transfer_requests` | `raw_transfer_requests` | transfer_id, from_clinic_id, to_clinic_id, ndc, lot_number, quantity, value_usd, requested_by, requested_date, status, received_date, cold_chain, **audit_trail** |

New ids: wastage `WL-A#####`, claims `RC-A#####`, transfers `TR-A####` (A = app-created, distinguishable from seeded rows).

## Demo-critical invariants

- `DEMO_TODAY = 2026-12-16` (config) — all "days left", "days open", "window closes in" computations use it so numbers match the dashboard and Genie.
- At-risk query (`find_at_risk_logs`): `is_claimable AND claim_id IS NULL AND log_status <> 'rejected' AND filing_deadline BETWEEN DEMO_TODAY AND DEMO_TODAY + 7` → 8 logs, ≈ $55K on a fresh seed.
- After the agent's submit, those logs carry the new claim_id and the KPI "claims at risk" = 0; Reset demo restores 8.
- Policy lookup for a new log: Vantage expirations ≥ 2026-09-01 use RCP-VAN-2026 (30 days, partial vial not creditable); earlier use rev. 3.

## Sync

Boot-time one-shot Delta → Lakebase copy via the warehouse (talk track: Lakebase Synced Tables in production). Watch types: DATE → `date`, DOUBLE → `numeric`/`double precision`, BOOLEAN → `boolean`.
