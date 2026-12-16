# Horizon Community Oncology Network — Drug Waste & Refund Recovery

> Replacing SharePoint lists and spreadsheets with one governed, network-wide view of expiring inventory, wasted oncology drugs, and supplier refund claims — on Databricks.

## The Story

| | |
|---|---|
| **Company** | Horizon Community Oncology Network — 12 community oncology clinics, each with an in-clinic pharmacy dispensing high-cost infusion and oral oncology drugs |
| **Protagonist** | **Maya Patel**, Pharmacy Operations Manager (network level) — reviews and approves wastage logs, creates and tracks refund claims, sees all clinics |
| **Other users** | Pharmacists / pharmacy technicians (clinic level), Finance / leadership (read-only), Admin (reference data: drugs, clinics, suppliers, refund policies) |
| **Catalyst** | Over the last month, expired oncology drugs were logged inconsistently across SharePoint and spreadsheets, and several refund claims were missed or delayed. Wastage built up in October and peaked at **~$269K in November (≈3× the ~$90K/month baseline)** — a batch of Keytruda / Opdivo / Darzalex lots expired at Riverside and Lakeview clinics, peaking ~4–5 weeks ago and decaying since. Since 2026-09-01, supplier **Vantage Oncology Wholesale** has credited **~$0** of ~$220K resolved claimable credit (denied or never claimed), vs **~62–77%** recovery for the rest of the network. |
| **Journey** | Maya opens the dashboard → spots lots expiring in 30/60/90 days and which clinics hold near-expiry stock → asks Genie which drugs should be transferred first → reviews late or incomplete wastage logs → checks claim status by supplier → compares recovery rates across the network → asks Genie *why* Vantage claims are being denied |
| **Root cause** | Vantage's **Returns & Credit Policy rev. 4 (effective 2026-09-01)** cut the claim filing window from 90 to **30 days after expiration** and made partial-vial waste non-creditable. Riverside and Lakeview log expired drugs **~23 days late** on average (vs ~4 days elsewhere), so their claims land outside the window and are denied. |
| **Resolution** | Staff log wasted drugs at the point of discovery; Maya drafts refund claims for approval and tracks them Draft → Submitted → Approved → Credited / Denied; near-expiry stock is transferred to clinics with demand. Leadership gets live analytics on wastage $, refunds recovered, outstanding claims and supplier performance. |
| **Impact** | **~$1.33M** annual oncology drug wastage; **~$550K** of stock expiring in the next 90 days (≈$210K transferable to clinics with demand); **~$234K** of credit denied or never claimed in the last quarter. Estimated savings: **~$650K annually** (avoided wastage via transfers + recovered credits). |

---

## Overview

Horizon's pharmacies hold millions of dollars of oncology inventory — a single vial of pembrolizumab costs ~$5,800 at acquisition. When a lot expires on the shelf, a pharmacist has to record it and someone has to file a credit claim with the supplier or wholesaler before the supplier's return window closes. Today that lives in SharePoint lists and spreadsheets: expired drugs are logged inconsistently or late, claims are missed or delayed, there's no early warning for drugs about to expire, and no network-wide view of wastage by drug, clinic or supplier for vendor negotiations.

This demo replaces that manual tracking with a governed lakehouse: the inventory system, the wastage log, refund claims and inter-clinic transfers land in Unity Catalog (in production via **Lakeflow Connect**, including the existing SharePoint lists), and Maya's team works from one **AI/BI dashboard** whose pages mirror the operational screens the brief asks for — **Expiring Soon**, **Wastage Log Review**, **Refund Claims Tracker**, and **Leadership Analytics** (transfer opportunities sit on Expiring Soon). A **Genie agent** answers questions over the same data *and* over the supplier refund policy PDFs, so "why was this claim denied?" gets a cited answer.

**Duration:** 8–10 minutes.

---

## Key Numbers

| Metric | Value |
|--------|-------|
| Clinics / suppliers / drugs | 12 clinics · 5 suppliers · 24 oncology drugs (NDC) |
| Baseline monthly wastage | ~$90K |
| Peak month (November 2026) | ~$269K (≈3×) — Riverside + Lakeview, peak week ~4–5 weeks ago |
| Annual wastage (trailing 12 months) | ~$1.33M |
| Refund recovery rate, other suppliers (credited ÷ credited + denied + never claimed) | ~77% before Sep · ~62% since |
| Vantage Oncology Wholesale recovery rate | ~78% before Sep 1 → **~0% since** ($75K denied, $144K never claimed) |
| Avg days expiry → logged — Riverside / Lakeview | ~23 days (others ~4 days) |
| Vantage claim filing window (policy rev. 4, eff. 2026-09-01) | 30 days after expiration (was 90) |
| Credit denied or never claimed, last quarter | ~$234K |
| Outstanding claims (Submitted + Approved, not yet credited) | ~$115K |
| Avg days submitted → credited | ~38 days (Vantage ~65) |
| Inventory expiring in next 30 / 60 / 90 days | ~$135K / ~$318K / ~$550K |
| Unclaimed logs whose filing window closes in the next 7 days | 8 logs · ~$55K |
| Logs pending review / incomplete | 57 / 193 |
| Near-expiry stock transferable to clinics with demand | ~$210K (7 lots) |
| Estimated annual savings | ~$650K |

---

## Demo Walkthrough

**Frame:** Monday morning. Finance just asked Maya why refund credits are down while wastage is up. Last month's numbers came from five different spreadsheets.

### Act 1 — Expiring Soon: what can we still save? (1–2 min)

**Open the Horizon Oncology Drug Waste & Refunds dashboard → "Expiring Soon" page.**

KPI tiles: **$135K expiring in 30 days, $318K in 60, $550K in 90.** The bar chart by clinic, stacked 30/60/90, shows Riverside and Lakeview holding the most near-expiry stock. Filter by clinic or drug; the lot table lists NDC, lot number, expiration date, quantity, unit cost and $ at risk — and the **"Transfer to another clinic"** table ranks the moves (destination = clinic with the highest projected demand for that drug).

> *"This is **AI/BI Dashboards** on governed **Unity Catalog** tables. The inventory and dispensing data arrive through **Lakeflow Connect** — the pharmacy system, the wholesaler feeds and even the SharePoint lists the team uses today — no custom plumbing."*

### Act 2 — Ask Genie which drugs to transfer first (1 min)

**Open the Genie agent.** Maya asks: *"Which near-expiry drugs should we transfer first, and to which clinic?"*

Genie ranks lots by $ at risk where the holding clinic's projected usage before expiry is below on-hand quantity and another clinic has demand: Darzalex at Lakeview → Brookhaven ($59K), Keytruda at Riverside → Northgate ($41K, 19 days left), Opdivo at Lakeview → Brookhaven. ~$210K transferable across 7 lots.

### Act 3 — Wastage Log Review: late and incomplete logs (1 min)

**Dashboard → "Wastage Log Review" page.** Weekly wastage $ (Riverside & Lakeview vs others) shows the spike peaking ~4–5 weeks ago, decaying since. The "days from expiry to log" chart makes the problem obvious: **Riverside and Lakeview log ~23 days late**, everyone else ~4. A table of pending-approval and incomplete logs (missing lot number or unit cost) is Maya's review queue. Reasons split: expired, damaged, partial-vial waste, recall.

### Act 4 — Refund Claims Tracker + supplier performance (1–2 min)

**Dashboard → "Refund Claims" page.** Claim status funnel Draft → Submitted → Approved → Credited / Denied, with claim vs credited $ by supplier. **Vantage Oncology Wholesale stands out: recovery ~78% before Sep 1 → ~0% since, vs 62–77% for everyone else**, avg 65 days to credit; the largest denied $ carry reason *"Filed outside return window"* ($48K), followed by *"Partial-vial waste not eligible"*. Outstanding claims ~$115K.

### Act 5 — Ask Genie *why* (1 min, the wow moment)

Maya asks Genie (Agent mode): *"Why are so many Vantage claims being denied?"*

Genie combines the data (denials since September, reason "Filed outside return window", Riverside + Lakeview late logging) with the **Vantage Returns & Credit Policy rev. 4** PDF: *"Effective 2026-09-01, claims must be filed within 30 days of the expiration date (previously 90). Partial-vial waste is not eligible for credit."* — citing the document by name. Follow-up: *"Which open wastage logs will miss a supplier filing window in the next 7 days?"* → 8 logs, ~$55K of credit — the to-do list that recovers money this week.

> *"This is a **Genie agent** — tables and policy documents in one conversation, with citations. No one had to read five supplier PDFs to find the rule that changed."*

### Act 6 — The Horizon Pharmacy Waste & Refunds app: fix it this week (2 min, the action moment)

**Open the Horizon Pharmacy Waste & Refunds app** (Databricks Apps + Lakebase) — the operational tool that replaces the SharePoint lists.

- **Expiring Soon**: a clinic × 30/60/90-day heat grid (Riverside and Lakeview glow red) and a "Move these first" list. Maya clicks **Transfer to another clinic** on the Darzalex lot → request lands in Lakebase.
- **Log Waste**: a pharmacist logs an expired Keytruda vial in 20 seconds; the form immediately shows *"Vantage · claim must be filed within 30 days (rev. 4)"*.
- In the assistant dock Maya asks: *"Which wastage logs will miss a supplier filing window this week?"* → 8 logs, ~$55K. *"Draft refund claims for them."* → the agent groups them by supplier and **stops for approval**. Maya says *"Yes"* → 8 claims are created as **Submitted** in Lakebase, the Claims tracker KPIs tick, "claims at risk" drops to 0 and every claim gets an audit trail.

> *"**Databricks Apps** hosts the tool with SSO; every write is stamped with Maya's identity. **Lakebase** is the operational Postgres behind the forms, approvals and claim statuses — under the same Unity Catalog governance as the lakehouse. The assistant uses the same **Genie agent** as Act 5."*

### Act 7 — Leadership Analytics + Genie One (1 min)

**Dashboard → "Leadership Analytics" page** (also embedded in the app's Analytics page): wastage $ by month, clinic, drug and supplier; refund recovery rate; average days to credit; top wasted drugs. Finance opens the same dashboard and Genie agent from **Genie One** — read-only, governed by the same Unity Catalog permissions. **Genie Code** built and tunes the dashboard and the SQL behind it.

### Closing

> *"Staff log wasted drugs at the point of discovery, Maya drafts and tracks every claim to credit, near-expiry stock moves to clinics with demand, and leadership negotiates with suppliers on real numbers. ~$650K a year back to the network — on one governed platform."*

---

## Brief coverage — the operational screens

| Brief screen | Where it lives in this demo |
|---|---|
| Expiring Soon dashboard (30/60/90 days, filter by clinic & drug, transfer action) | App **Expiring Soon** page (heat grid + Transfer action) and dashboard page "Expiring Soon"; Genie answers "transfer to which clinic?" |
| Log expired / wasted drug form (clinic, NDC, lot, expiration, qty, unit cost, reason, photo/notes, logged by) | App **Log Waste** page → writes to Lakebase `wastage_logs`; **Wastage Review** page is the manager approval queue |
| Refund claims tracker (Draft → Submitted → Approved → Credited / Denied) | App **Refund Claims** page (status actions in Lakebase) + dashboard page "Refund Claims" |
| Inter-clinic transfer request | App **Transfers** page (requested → in_transit → received) seeded from `raw_transfer_requests` + `gold_transfer_candidates` |
| Analytics (wastage $ by month/clinic/drug/supplier, recovery rate, days to credit, top wasted drugs) | Dashboard page "Leadership Analytics" + Genie |
| Roles (clinic pharmacist, network ops manager, finance read-only, admin) | App role switcher (clinic-scoped pharmacist, manager approvals, read-only finance, admin **Reference Data** page) + Unity Catalog permissions |

---

## Products Showcased

| Product | Mode | What it does in this demo |
|---------|------|---------------------------|
| **Synthetic Data Generation** | Build | Generates 12 months of Horizon data — clinics, suppliers, drugs (NDC), refund policies, inventory lots, dispensing, wastage logs, refund claims, transfers — with the Riverside/Lakeview late-logging spike and the Vantage recovery collapse baked in. |
| **Unstructured documents** | Build | Supplier returns & credit policy PDFs, the Horizon wastage SOP and a Q3 supplier review in a UC volume attached to the Genie agent — the source of the "why" (Vantage policy rev. 4). |
| **AI/BI Dashboards** | Build | Four pages: Expiring Soon (with transfer opportunities), Wastage Log Review, Refund Claims, and Leadership Analytics. |
| **Genie** | Build | Natural-language agent over the gold tables + policy PDFs: transfer prioritization, claim denial root cause, filing-window deadlines. |
| **Databricks Apps** | Build | Horizon Pharmacy Waste & Refunds console: Expiring Soon, Log Waste, Wastage Review, Refund Claims, Transfers, Analytics, Reference Data + an assistant that drafts claims and waits for approval. |
| **Lakebase** | Build | Operational Postgres behind the app — wastage logs, claims, transfers, inventory and reference data, with append-only audit trails. |
| **Lakeflow Connect** | Talk track | How pharmacy inventory, wholesaler feeds and the legacy SharePoint lists land in Unity Catalog. |
| **Unity Catalog** | Talk track | One permission model for clinic pharmacists, network ops, read-only finance and admins; lineage from raw to gold. |
| **Genie One** | Talk track | Finance and leadership's front door to the same dashboard and Genie agent. |
| **Genie Code** | Talk track | AI assistant that authored the transforms, dashboard SQL and Genie instructions. |
