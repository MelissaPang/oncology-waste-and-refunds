# App Specification — Horizon Pharmacy Waste & Refunds Console

> **Build-time note.** Read `DEMO_SKILL_DIR/app/app.md` FIRST and follow it end-to-end (rsync template → customize → Lakebase → env → smoke test). Keep the plumbing (chat dock + streaming + thinking panel, MLflow tracing, OBO auth, Delta→Lakebase sync, Drizzle migrations, `${VAR}` config, Reset demo). **Rewrite every page** — this is NOT a returns queue. On conflict: `app.md` governs *how*, this spec governs *what*. Data facts (names, IDs, numbers) come from `specifications/01-lakeflow.md` § E "As built".

## Pitch

The operational app that **replaces Horizon's SharePoint lists and spreadsheets**. Pharmacists see what is about to expire and move it, log waste at the point of discovery in seconds, and Maya Patel (Pharmacy Operations Manager) approves logs and drives every supplier refund claim from Draft to Credited. An in-app assistant (Genie agent over the gold tables + supplier policy PDFs) explains *why* Vantage claims are denied and drafts the claims that still beat the filing window — then waits for Maya's approval before writing them to Lakebase. Leadership analytics come from the existing AI/BI dashboard.

App name: **Horizon Pharmacy Waste & Refunds** (`branding.appName`, browser title). Tracker id: `oncology-waste-refunds-1376bb`.

## Users & roles (role switcher in the header — demo only, no real auth gating)

| Role | Sees / can do |
|---|---|
| **Pharmacist / pharmacy tech** (clinic level — default clinic **Riverside**) | Their clinic's Expiring Soon + alerts, Log waste form, request transfers. |
| **Pharmacy operations manager** (Maya Patel — **default role**) | All clinics; approve/reject wastage logs; create, submit and track refund claims; approve transfers. |
| **Finance / leadership** (read-only) | Analytics page + Claims tracker read-only; action buttons disabled. |
| **Admin** | Reference data page: drugs, clinics, suppliers, refund policies (edit unit cost / policy window in Lakebase). |

The role switcher filters data (pharmacist → one clinic) and enables/disables buttons. Every write is stamped with the OBO user email + selected role in the audit trail.

## Pages (sidebar order)

| Page | Purpose | Spec |
|---|---|---|
| **Home** | Story + KPI strip + "Today's actions" (claims at risk of missing the filing window, logs pending review, lots expiring ≤30 d) + starter chips | here |
| **Expiring Soon** | Lots expiring in 30/60/90 days, filter clinic + drug, **Transfer to another clinic** action | `01_SCREENS.md` |
| **Log Waste** | The log-expired/wasted-drug form | `01_SCREENS.md` |
| **Wastage Review** | Manager approval queue for logs | `01_SCREENS.md` |
| **Refund Claims** | Claims tracker with status flow Draft → Submitted → Approved → Credited / Denied | `01_SCREENS.md` |
| **Transfers** | Inter-clinic transfer requests + recommended moves | `01_SCREENS.md` |
| **Analytics** | Embedded AI/BI dashboard (`dashboardId`) + 2 live warehouse charts | `02_ANALYTICS.md` |
| **Reference Data** (admin) | Drugs, clinics, suppliers, refund policies | `01_SCREENS.md` |

## Home

- **Hero**: Maya Patel, Pharmacy Operations Manager, Horizon Community Oncology Network (12 clinics).
- **Headline**: "Vantage refund recovery fell to 0% after its Sep 1 policy change — and $550K of stock expires in 90 days."
- **Situation**: wastage spiked to ~$269K in November (≈3× baseline) at Riverside and Lakeview, which log expired drugs ~23 days late; Vantage rev. 4 cut the claim window to 30 days.
- **Goal**: log at discovery, file every claim inside the window, move near-expiry stock first.
- **KPI strip** (live from Lakebase, tick on writes): $ expiring ≤30 d · logs pending review · open claims $ (Draft+Submitted+Approved) · credited $ (12 mo) · **claims at risk (window closes ≤7 d)**.
- **Starter chips** (in order): "Why are so many Vantage claims being denied?" · "Which near-expiry drugs should we transfer first?" · "Which wastage logs will miss a supplier filing window this week?"
- **Featured action**: "Recover this week's at-risk credits" → opens the dock with the scripted prompt (see Assistant).

## Assistant (chat dock, every page)

Model `databricks-gpt-5-4`. Tools:

1. `ask_data` — Genie agent (`genieSpaceId`, Agent mode; tables + policy PDFs). Read-only answers with citations.
2. `find_at_risk_logs` (Lakebase read) — approved/pending wastage logs with **no claim**, claimable under policy, whose `filing_deadline` is within N days (default 7). Returns rows + total claimable $.
3. `draft_refund_claims` (no write) — builds the claim batch for those logs: per supplier, amount = claimable amount, policy id, required docs check (lot number present). Returns the draft summary.
4. `create_and_submit_claims` (Lakebase write, **only after explicit "yes"**) — one transaction: insert claims with status `Submitted`, `submitted_date = today`, append audit entry to each claim and to the source wastage log, mark logs `claim_status = Submitted`. Emits `dataMutated`.
5. `request_transfer` (Lakebase write, after "yes") — creates transfer requests from `transfer_candidates` (by priority rank or lot).
6. `send_supplier_email` (mock) — returns a realistic confirmation string (e.g. "Claim batch CB-1376-0001 sent to credits@vantageonc.example").

**3-phase chain** (discover → draft + STOP → execute):
1. "Which wastage logs will miss a filing window this week?" → `find_at_risk_logs` → 8 logs, ~$55K.
2. "Draft the claims" → `draft_refund_claims` → table grouped by supplier, flags any log missing a lot number → **stops: "Shall I create and submit these N claims?"**
3. "Yes" → `create_and_submit_claims` + `send_supplier_email` → Claims page KPIs tick (Submitted +N, open claims $ up), Home "claims at risk" drops to 0, rows flip, audit timeline grows.

`assistantScript` (scripted chips, `triggerAfter` keywords):
1. "Why are so many Vantage claims being denied?"
2. "Which wastage logs will miss a supplier filing window this week?" (triggerAfter: `30`/`window`)
3. "Draft refund claims for them." (triggerAfter: `filing deadline`/`at risk`)
4. "Yes, create and submit them." (triggerAfter: `approve`/`Shall I`)
5. "Now transfer the top 3 near-expiry lots to the clinics with demand." (triggerAfter: `submitted`)

## Databricks capabilities mapped

| Capability | Where |
|---|---|
| **Databricks Apps** | Hosts the console; OBO identity stamps every write. |
| **Lakebase** | OLTP store for wastage logs, claims, transfers, inventory, reference data; form submissions + approvals write here. |
| **Genie agent + documents** | `ask_data` tool; policy PDFs cited. |
| **AI/BI Dashboard** | Analytics page iframe. |
| **SQL Warehouse / Delta** | Boot-time sync source + live analytics charts. |
| **MLflow tracing** | Every assistant turn traced; thumbs feedback. |
| **Unity Catalog** | Same governance for Delta, Lakebase, Genie, dashboard (talk track). |

## Look & feel

Clinical, calm, light theme. Primary deep teal `#0B5563`, accent amber `#F2B134` (expiring), alert red `#D9534F` (≤30 d / denied / at risk), success `#3FA37C` (credited). Font: Inter / IBM Plex Sans. Reserve bottom padding so the chat FAB never covers content.
