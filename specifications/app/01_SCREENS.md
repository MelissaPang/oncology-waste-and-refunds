# Operational screens

All screens read/write **Lakebase** (`app.*` mirror, see `03_DATA_MODEL.md`) and refetch on `dataMutated`. Global header: role switcher + clinic selector (pharmacist role) + Reset demo.

## Expiring Soon — the visual hook

**Screenshot sentence:** *"A clinic × expiry heat strip where Riverside and Lakeview glow red, with a ranked 'Transfer to another clinic' list beside it."*

- Filters: clinic (multi), drug (multi), window toggle **30 / 60 / 90 days** (cumulative).
- KPI cards: $ expiring ≤30 / ≤60 / ≤90 d, transferable $ (from `transfer_candidates`). Expected ≈ $135K / $318K / $550K / $210K.
- **Hero**: grid — rows = 12 clinics, columns = 0-30 / 31-60 / 61-90 day buckets, cell = $ at risk, colour intensity red→amber→blue. Click a cell → filters the lot table.
- **Lot table**: clinic, drug, NDC, lot, expiration date, days left (red pill ≤30), qty, unit cost, $ at risk, surplus units, suggested destination clinic. Row action **"Transfer to another clinic"** → opens the transfer modal prefilled (destination = suggested clinic, units = surplus).
- Right rail **"Move these first"**: top `transfer_candidates` by priority rank (Darzalex Lakeview → Brookhaven $59K, Keytruda Riverside → Northgate $41K, …) with one-click Request transfer.

## Log Waste — point-of-discovery form

Fields (all from the brief): **clinic** (default = role clinic), **drug (NDC)** searchable select (shows brand + generic + NDC, fills unit cost from reference data), **lot number** (select from that clinic's lots of the drug, or free text), **expiration date**, **quantity** (decimal allowed for partial vials), **unit cost** (prefilled, editable), **reason** (expired / damaged / partial-vial waste / recall), **photo or notes** (file input stored as filename + optional notes text; photo required when reason = damaged), **logged by** (OBO user, read-only) + role.

On submit: insert `wastage_logs` row (`log_status = pending_review`, `source_system = horizon_app`, `logged_date = today`, cost computed), append audit entry, show the **supplier and filing deadline** for this event (from the policy table) — e.g. *"Vantage Oncology Wholesale · claim must be filed by 2027-01-14 (30-day window, rev. 4)"* — and warn if partial-vial waste is not creditable for that supplier. If expiration_date is past and inventory has the lot, decrement on-hand quantity. Below the form: "Your recent logs" (last 10).

## Wastage Review (manager)

- KPI: pending review, incomplete (missing lot / unit cost), avg days expiry→log (Riverside/Lakeview ≈ 23 vs ≈ 4).
- Table of `pending_review` + incomplete logs: log id, clinic, drug, lot, expiration, qty, cost, reason, logged by, logged date, days late (red > 14), source system, filing deadline (red if ≤7 d and no claim).
- Row drawer: details + audit timeline; actions **Approve**, **Reject** (reason), **Approve & draft claim** (creates a `Draft` claim if claimable).

## Refund Claims tracker

- Status flow header: 5 pills **Draft → Submitted → Approved → Credited / Denied** with count + $ each (click = filter).
- Filters: supplier, clinic, status. KPIs: claimed $, credited $, outstanding $ (Submitted + Approved ≈ $115K), denied $, avg days to credit (Vantage ≈ 65 vs ≈ 38).
- Table: claim id, supplier, clinic, drug, lot, claim $, credited $, status, created / submitted / approved / credited / denied dates, days open, denial reason.
- Drawer: claim detail + linked wastage log + audit timeline; manager actions by status: Draft → **Submit**; Submitted → **Mark approved** / **Mark denied** (reason); Approved → **Record credit** (credited amount, date). Each action appends audit + stamps the date.
- Supplier strip: recovery rate per supplier (Vantage before Sep ≈ 78% → since ≈ 0% shown in red).

## Transfers

- Recommended moves (from `transfer_candidates`) + transfer requests table: transfer id, from → to clinic, drug, lot, qty, value, requested by/date, status `requested → in_transit → received` (or cancelled).
- Modal (from Expiring Soon or here): from clinic, to clinic (dropdown sorted by that drug's weekly usage), lot, units (≤ on hand), cold-chain checkbox for biologics (SOP PHM-121). Submit → `requested`; manager **Approve / Ship** (`in_transit`), receiving clinic **Receive** (`received` → moves on-hand quantity between clinics in `inventory_lots`).

## Reference Data (admin)

Tabs: Drugs (NDC, brand, generic, form, unit cost, primary supplier), Clinics, Suppliers, Refund policies (supplier, policy id, revision, effective date, filing window days, credit %, partial-vial creditable, document filename). Inline edit on unit cost and policy window (admin role only), audited.
