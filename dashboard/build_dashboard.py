"""Builds dashboard/dashboard.json — Horizon Oncology Drug Waste & Refunds (spec: specifications/04-ai-bi.md)."""
import json, os, sys

GENIE_ID = sys.argv[1] if len(sys.argv) > 1 else None
RED, AMBER, BLUE, TEAL, NAVY, GREY = "#D9534F", "#F2B134", "#328CC1", "#6FB7B7", "#0B3C5D", "#A7B4C2"
USD = {"type": "number-currency", "currencyCode": "USD", "abbreviation": "compact", "decimalPlaces": {"type": "max", "places": 1}}
PCT = {"type": "number-percent", "decimalPlaces": {"type": "max", "places": 0}}


def L(sql):
    return [l + "\n" for l in sql.strip().splitlines()]


datasets = [
    {"name": "ds_inventory", "displayName": "Inventory expiring ≤ 90 days", "queryLines": L("""
SELECT lot_record_id, clinic_name, drug_name, ndc, supplier_name, lot_number, expiration_date, quantity_on_hand,
       unit_cost_usd, value_at_risk_usd, days_to_expiry, expiry_bucket || ' days' AS expiry_bucket, surplus_units, surplus_value_usd,
       IF(days_to_expiry <= 30, value_at_risk_usd, 0) AS value_30d,
       IF(days_to_expiry <= 60, value_at_risk_usd, 0) AS value_60d,
       value_at_risk_usd AS value_90d
FROM gold_inventory_expiry
WHERE days_to_expiry <= 90
ORDER BY days_to_expiry""")},
    {"name": "ds_transfers", "displayName": "Transfer candidates", "queryLines": L("""
SELECT priority_rank, drug_name, ndc, lot_number, expiration_date, days_to_expiry, from_clinic_name AS clinic_name,
       to_clinic_name, to_clinic_avg_weekly_usage, surplus_units, transfer_units, transfer_value_usd
FROM gold_transfer_candidates
ORDER BY priority_rank""")},
    {"name": "ds_wastage", "displayName": "Wastage log", "queryLines": L("""
SELECT wastage_id, clinic_name, drug_name, ndc, supplier_name, lot_number, expiration_date, quantity, unit_cost_usd,
       wastage_cost_usd, reason, wastage_date, logged_date, days_expiry_to_log, is_late_log, is_incomplete,
       logged_by, logged_by_role, log_status, source_system, claim_status, filing_deadline,
       CASE WHEN clinic_name IN ('Riverside', 'Lakeview') THEN 'Riverside & Lakeview' ELSE 'Other 10 clinics' END AS clinic_group,
       CASE WHEN is_incomplete AND log_status = 'pending_review' THEN 'Pending · incomplete'
            WHEN is_incomplete THEN 'Incomplete' ELSE 'Pending review' END AS review_flag,
       IF(log_status = 'pending_review', 1, 0) AS is_pending,
       IF(is_incomplete, 1, 0) AS is_incomplete_n,
       IF(wastage_date >= date_sub(DATE'2026-12-16', 30), wastage_cost_usd, 0) AS wastage_last30
FROM gold_wastage
ORDER BY wastage_date""")},
    {"name": "ds_claims", "displayName": "Refund claims", "queryLines": L("""
SELECT claim_id, supplier_name, clinic_name, drug_name, reason, lot_number, expiration_date, claim_amount_usd,
       credited_amount_usd, status, CAST(status_order AS STRING) || ' ' || status AS status_step, is_outstanding,
       created_date, submitted_date, credited_date, denied_date, denial_reason, filed_days_after_expiry, days_to_credit, days_open,
       IF(is_outstanding, claim_amount_usd, 0) AS outstanding_usd,
       IF(status = 'Denied', claim_amount_usd, 0) AS denied_usd,
       IF(supplier_name = 'Vantage Oncology Wholesale', 'Vantage', 'Other suppliers') AS supplier_group
FROM gold_refund_claims
ORDER BY created_date""")},
    {"name": "ds_supplier", "displayName": "Supplier performance", "queryLines": L("""
SELECT supplier_name, month, wastage_usd, claimable_usd, claimed_usd, credited_usd, denied_usd, missed_usd, outstanding_usd,
       claim_count, denial_count, avg_days_to_credit,
       IF(month >= DATE'2026-09-01', 'Since Sep 1 (Vantage rev. 4)', 'Before Sep 1') AS policy_period
FROM gold_supplier_performance
WHERE month < DATE'2026-12-01'
ORDER BY month""")},
]
datasets.append({"name": "ds_review_queue", "displayName": "Review queue", "queryLines": L("""
SELECT wastage_id, clinic_name, drug_name, supplier_name, lot_number, expiration_date, quantity, unit_cost_usd, wastage_cost_usd, reason,
       logged_by, logged_date, days_expiry_to_log, source_system, filing_deadline, wastage_date,
       CASE WHEN is_incomplete AND log_status = 'pending_review' THEN 'Pending · incomplete'
            WHEN is_incomplete THEN 'Incomplete' ELSE 'Pending review' END AS review_flag
FROM gold_wastage
WHERE log_status = 'pending_review' OR (is_incomplete AND wastage_date >= DATE'2026-09-01')
ORDER BY log_status DESC, logged_date DESC""")})
datasets.append({"name": "ds_denials", "displayName": "Denied claims", "queryLines": L("""
SELECT claim_id, supplier_name, clinic_name, drug_name, denial_reason, claim_amount_usd, created_date,
       IF(supplier_name = 'Vantage Oncology Wholesale', 'Vantage', 'Other suppliers') AS supplier_group
FROM gold_refund_claims WHERE status = 'Denied'""")})
datasets[3]["columns"] = [
    {"displayName": "Recovery rate", "description": "Credited $ / claimed $", "expression": "SUM(`credited_amount_usd`) / SUM(`claim_amount_usd`)"}]
datasets[4]["columns"] = [
    {"displayName": "Recovery rate", "description": "Credited $ / (credited + denied + never-claimed $) — resolved credit only, claims still in flight excluded", "expression": "SUM(`credited_usd`) / (SUM(`credited_usd`) + SUM(`denied_usd`) + SUM(`missed_usd`))"},
    {"displayName": "Lost credit", "description": "Denied + never-claimed credit", "expression": "SUM(`denied_usd`) + SUM(`missed_usd`)"}]

_n = [0]


def W(name, ds, fields, spec, pos, disagg=False, orders=None):
    q = {"datasetName": ds, "fields": [{"name": n, "expression": e} for n, e in fields], "disaggregated": disagg}
    if orders:
        q["orders"] = orders
    return {"widget": {"name": name, "queries": [{"name": "main_query", "query": q}], "spec": spec},
            "position": dict(zip(["x", "y", "width", "height"], pos))}


def text(name, lines, pos):
    return {"widget": {"name": name, "multilineTextboxSpec": {"lines": lines}}, "position": dict(zip(["x", "y", "width", "height"], pos))}


def frame(title, desc=None):
    f = {"showTitle": True, "title": title}
    if desc:
        f.update(showDescription=True, description=desc)
    return f


def counter(name, ds, expr_name, expr, title, pos, fmt=USD, desc=None):
    return W(name, ds, [(expr_name, expr)], {"version": 2, "widgetType": "counter",
             "encodings": {"value": {"fieldName": expr_name, "displayName": title, "format": fmt}}, "frame": frame(title, desc)}, pos)


def bar(name, ds, x, y, color, title, pos, desc=None, horizontal=False, mappings=None, layout=None, xfmt=None, yfmt=None, sort=None):
    fields = [x, y] + ([color] if color else [])
    xs = {"fieldName": x[0], "scale": {"type": "categorical" if not horizontal else "quantitative"}, "displayName": x[2] if len(x) > 2 else x[0]}
    ys = {"fieldName": y[0], "scale": {"type": "quantitative" if not horizontal else "categorical"}, "displayName": y[2] if len(y) > 2 else y[0]}
    if x[0].startswith("weekly(") or x[0].startswith("monthly("):
        xs["scale"]["type"] = "temporal"
    if sort:
        (ys if horizontal else xs)["scale"]["sort"] = sort
    if xfmt: xs["format"] = xfmt
    if yfmt: ys["format"] = yfmt
    enc = {"x": xs, "y": ys}
    if color:
        enc["color"] = {"fieldName": color[0], "scale": {"type": "categorical"}, "displayName": color[2] if len(color) > 2 else color[0]}
        if mappings:
            enc["color"]["scale"]["mappings"] = [{"value": k, "color": v} for k, v in mappings.items()]
    spec = {"version": 3, "widgetType": "bar", "encodings": enc, "frame": frame(title, desc)}
    if layout:
        spec["mark"] = {"layout": layout}
    return W(name, ds, [(f[0], f[1]) for f in fields], spec, pos)


def table(name, ds, cols, title, pos, desc=None):
    fields = [(c[0], f"`{c[0]}`") for c in cols]
    enc = []
    for c in cols:
        e = {"fieldName": c[0], "displayName": c[1]}
        if len(c) > 2 and c[2]:
            e["format"] = c[2]
        if len(c) > 3 and c[3]:
            e["style"] = c[3]
        enc.append(e)
    return W(name, ds, fields, {"version": 2, "widgetType": "table", "encodings": {"columns": enc}, "frame": frame(title, desc)}, pos, disagg=True)


USD0 = {"type": "number-currency", "currencyCode": "USD", "decimalPlaces": {"type": "max", "places": 0}}
DAYS_STYLE = {"type": "basic", "rules": [
    {"condition": {"operand": {"type": "data-value", "value": "30"}, "operator": "<="}, "backgroundColor": {"hex": "#F8D7D6"}}]}
BUCKETS = {"0-30 days": RED, "31-60 days": AMBER, "61-90 days": BLUE}

# ── Page 1: Expiring Soon ───────────────────────────────────────────────────
p1 = [
    text("p1_title", ["# Expiring Soon — use it or move it\n",
                      "**$135K of oncology inventory expires in the next 30 days, $317K within 60 and $550K within 90.** Most of it sits at **Riverside and Lakeview**, "
                      "where an immunotherapy trial closed and Keytruda, Opdivo and Darzalex demand dropped. Northgate and Brookhaven use the same drugs every week. "
                      "The *Transfer to another clinic* table ranks the lots to move first (SOP PHM-121). Filter by clinic or drug on the left."], (0, 0, 12, 2)),
    counter("kpi_30", "ds_inventory", "sum(value_30d)", "SUM(`value_30d`)", "Expiring ≤ 30 days", (0, 2, 3, 3)),
    counter("kpi_60", "ds_inventory", "sum(value_60d)", "SUM(`value_60d`)", "Expiring ≤ 60 days", (3, 2, 3, 3)),
    counter("kpi_90", "ds_inventory", "sum(value_90d)", "SUM(`value_90d`)", "Expiring ≤ 90 days", (6, 2, 3, 3)),
    counter("kpi_transfer", "ds_transfers", "sum(transfer_value_usd)", "SUM(`transfer_value_usd`)", "Transferable to clinics with demand", (9, 2, 3, 3)),
    bar("risk_by_clinic", "ds_inventory", ("sum(value_at_risk_usd)", "SUM(`value_at_risk_usd`)", "$ at risk"), ("clinic_name", "`clinic_name`", "Clinic"),
        ("expiry_bucket", "`expiry_bucket`", "Expires in"), "$ at risk by clinic — 30 / 60 / 90 days", (0, 5, 6, 6),
        desc="Riverside and Lakeview hold most of the near-expiry value.", horizontal=True, mappings=BUCKETS, xfmt=USD, sort={"by": "value"}),
    bar("risk_by_drug", "ds_inventory", ("sum(value_at_risk_usd)", "SUM(`value_at_risk_usd`)", "$ at risk"), ("drug_name", "`drug_name`", "Drug"),
        ("expiry_bucket", "`expiry_bucket`", "Expires in"), "$ at risk by drug", (6, 5, 6, 6), horizontal=True, mappings=BUCKETS, xfmt=USD,
        sort={"by": "value"}),
    table("transfer_table", "ds_transfers", [
        ("priority_rank", "Priority"), ("drug_name", "Drug"), ("ndc", "NDC"), ("lot_number", "Lot"), ("expiration_date", "Expires"),
        ("days_to_expiry", "Days left", None, DAYS_STYLE), ("clinic_name", "From clinic"), ("to_clinic_name", "Transfer to"),
        ("to_clinic_avg_weekly_usage", "Dest. weekly use"), ("transfer_units", "Units"), ("transfer_value_usd", "Value saved", USD0)],
        "Transfer to another clinic — recommended moves", (0, 11, 12, 5),
        desc="Lots the holding clinic won't use before expiry, matched to the clinic with the highest weekly demand."),
    table("lots_table", "ds_inventory", [
        ("clinic_name", "Clinic"), ("drug_name", "Drug"), ("ndc", "NDC"), ("lot_number", "Lot"), ("expiration_date", "Expires"),
        ("days_to_expiry", "Days left", None, DAYS_STYLE), ("quantity_on_hand", "Qty"), ("unit_cost_usd", "Unit cost", USD0),
        ("value_at_risk_usd", "$ at risk", USD0), ("surplus_units", "Surplus units"), ("supplier_name", "Supplier")],
        "All lots expiring within 90 days", (0, 16, 12, 7)),
]

# ── Page 2: Wastage Log Review ──────────────────────────────────────────────
GROUP = {"Riverside & Lakeview": RED, "Other 10 clinics": BLUE}
p2 = [
    text("p2_title", ["# Wastage Log Review — late and incomplete logs\n",
                      "**Wastage built up in October and spiked to ~$269K in November (≈3× the ~$90K monthly baseline)**, driven by expired Vantage immunotherapy lots at Riverside and Lakeview, and is now back toward normal. "
                      "Those two clinics log expired drugs **~23 days after expiration** (everyone else ~4), still mostly in spreadsheets, which is why supplier filing windows are missed. "
                      "The review queue at the bottom lists logs waiting for approval or missing a lot number or unit cost."], (0, 0, 12, 2)),
    counter("kpi_w30", "ds_wastage", "sum(wastage_last30)", "SUM(`wastage_last30`)", "Wastage, last 30 days", (0, 2, 3, 3)),
    counter("kpi_pending", "ds_wastage", "sum(is_pending)", "SUM(`is_pending`)", "Logs pending review", (3, 2, 3, 3), fmt={"type": "number-plain"}),
    counter("kpi_incomplete", "ds_wastage", "sum(is_incomplete_n)", "SUM(`is_incomplete_n`)", "Incomplete logs", (6, 2, 3, 3), fmt={"type": "number-plain"}),
    counter("kpi_daystolog", "ds_wastage", "avg(days_expiry_to_log)", "AVG(`days_expiry_to_log`)", "Avg days expiry → log", (9, 2, 3, 3),
            fmt={"type": "number-plain", "decimalPlaces": {"type": "max", "places": 1}}),
    bar("weekly_wastage", "ds_wastage", ("weekly(wastage_date)", 'DATE_TRUNC("WEEK", `wastage_date`)', "Week"),
        ("sum(wastage_cost_usd)", "SUM(`wastage_cost_usd`)", "Wastage $"), ("clinic_group", "`clinic_group`", "Clinics"),
        "Weekly wastage $ — Riverside & Lakeview vs the rest of the network", (0, 5, 12, 6),
        desc="The November spike is almost entirely Riverside & Lakeview expired immunotherapy.", mappings=GROUP, yfmt=USD),
    bar("days_to_log", "ds_wastage", ("avg(days_expiry_to_log)", "AVG(`days_expiry_to_log`)", "Avg days expiry → log"), ("clinic_name", "`clinic_name`", "Clinic"),
        ("clinic_group", "`clinic_group`", "Clinics"), "Avg days from expiration to log, by clinic", (0, 11, 6, 6),
        desc="SOP PHM-114 target: logged within 7 days of expiration.", horizontal=True, mappings=GROUP, sort={"by": "value"}),
    bar("by_reason", "ds_wastage", ("sum(wastage_cost_usd)", "SUM(`wastage_cost_usd`)", "Wastage $"), ("reason", "`reason`", "Reason"),
        ("clinic_group", "`clinic_group`", "Clinics"), "Wastage $ by reason", (6, 11, 6, 6), horizontal=True, mappings=GROUP, xfmt=USD,
        sort={"by": "value"}),
    text("p2_queue_hdr", ["## Review queue\n", "Logs pending manager approval or missing required fields (lot number, unit cost)."], (0, 17, 12, 1)),
]
queue = table("review_queue", "ds_review_queue", [
    ("wastage_id", "Log"), ("review_flag", "Flag"), ("clinic_name", "Clinic"), ("drug_name", "Drug"), ("lot_number", "Lot"),
    ("expiration_date", "Expires"), ("quantity", "Qty"), ("unit_cost_usd", "Unit cost", USD0), ("wastage_cost_usd", "Cost", USD0),
    ("reason", "Reason"), ("logged_by", "Logged by"), ("logged_date", "Logged"), ("days_expiry_to_log", "Days late"),
    ("source_system", "Source"), ("filing_deadline", "Claim deadline")], "Pending or incomplete wastage logs", (0, 18, 12, 7))
p2.append(queue)

# ── Page 3: Refund Claims ───────────────────────────────────────────────────
STATUS = {"1 Draft": GREY, "2 Submitted": BLUE, "3 Approved": NAVY, "4 Credited": TEAL, "5 Denied": RED}
SG = {"Vantage": RED, "Other suppliers": BLUE}
p3 = [
    text("p3_title", ["# Refund Claims Tracker — Draft → Submitted → Approved → Credited / Denied\n",
                      "**Vantage Oncology Wholesale recovery collapsed after 2026-09-01**, when its Returns & Credit Policy rev. 4 cut the filing window from 90 to **30 days after expiration** "
                      "and made partial-vial waste non-creditable. Late logs from Riverside & Lakeview now miss the window, and Vantage takes ~2 months to pay. Ask Genie *why* to get the cited policy."], (0, 0, 12, 2)),
    counter("kpi_claimed", "ds_claims", "sum(claim_amount_usd)", "SUM(`claim_amount_usd`)", "Claimed", (0, 2, 2, 3)),
    counter("kpi_credited", "ds_claims", "sum(credited_amount_usd)", "SUM(`credited_amount_usd`)", "Credited", (2, 2, 2, 3)),
    counter("kpi_outstanding", "ds_claims", "sum(outstanding_usd)", "SUM(`outstanding_usd`)", "Outstanding (awaiting credit)", (4, 2, 3, 3)),
    counter("kpi_denied", "ds_claims", "sum(denied_usd)", "SUM(`denied_usd`)", "Denied", (7, 2, 2, 3)),
    counter("kpi_dtc", "ds_claims", "avg(days_to_credit)", "AVG(`days_to_credit`)", "Avg days submitted → credited", (9, 2, 3, 3),
            fmt={"type": "number-plain", "decimalPlaces": {"type": "max", "places": 0}}),
    bar("status_flow", "ds_claims", ("status_step", "`status_step`", "Status"), ("sum(claim_amount_usd)", "SUM(`claim_amount_usd`)", "Claim $"),
        ("status_step", "`status_step`", "Status"), "Claims by status ($)", (0, 5, 4, 6), mappings=STATUS, yfmt=USD,
        sort={"by": "custom-order", "orderedValues": list(STATUS)}),
    W("claim_vs_credit", "ds_claims", [("supplier_name", "`supplier_name`"), ("sum(claim_amount_usd)", "SUM(`claim_amount_usd`)"),
                                        ("sum(credited_amount_usd)", "SUM(`credited_amount_usd`)")],
      {"version": 3, "widgetType": "bar", "mark": {"layout": "group"}, "frame": frame("Claimed vs credited $ by supplier"),
       "encodings": {"y": {"fieldName": "supplier_name", "scale": {"type": "categorical"}, "displayName": "Supplier"},
                     "x": {"scale": {"type": "quantitative"}, "format": USD, "fields": [
                         {"fieldName": "sum(claim_amount_usd)", "displayName": "Claimed"},
                         {"fieldName": "sum(credited_amount_usd)", "displayName": "Credited"}]}}}, (4, 5, 8, 6)),
    W("recovery_period", "ds_supplier", [("supplier_name", "`supplier_name`"), ("policy_period", "`policy_period`"),
                                          ("measure(Recovery rate)", "MEASURE(`Recovery rate`)")],
      {"version": 3, "widgetType": "bar", "mark": {"layout": "group"},
       "frame": frame("Refund recovery rate by supplier — before vs since Sep 1", "Recovery = credited $ ÷ (credited + denied + never-claimed $). Claims still in flight are excluded."),
       "encodings": {"y": {"fieldName": "supplier_name", "scale": {"type": "categorical"}, "displayName": "Supplier"},
                     "x": {"fieldName": "measure(Recovery rate)", "scale": {"type": "quantitative"}, "format": PCT, "displayName": "Recovery rate"},
                     "color": {"fieldName": "policy_period", "scale": {"type": "categorical", "mappings": [
                         {"value": "Before Sep 1", "color": BLUE}, {"value": "Since Sep 1 (Vantage rev. 4)", "color": AMBER}]}, "displayName": "Period"}}},
      (0, 11, 6, 6)),
    bar("denials", "ds_denials", ("sum(claim_amount_usd)", "SUM(`claim_amount_usd`)", "Denied $"), ("denial_reason", "`denial_reason`", "Denial reason"),
        ("supplier_group", "`supplier_group`", "Supplier"), "Denied $ by reason", (6, 11, 6, 6), horizontal=True, mappings=SG, xfmt=USD, sort={"by": "value"}),
]
p3.append(table("open_claims", "ds_claims", [
    ("claim_id", "Claim"), ("status", "Status"), ("supplier_name", "Supplier"), ("clinic_name", "Clinic"), ("drug_name", "Drug"),
    ("lot_number", "Lot"), ("claim_amount_usd", "Claim $", USD0), ("credited_amount_usd", "Credited $", USD0), ("submitted_date", "Submitted"),
    ("days_open", "Days open"), ("filed_days_after_expiry", "Filed days after expiry"), ("denial_reason", "Denial reason")],
    "Claims detail", (0, 17, 12, 7), desc="Sort by Days open to chase overdue credits; filter Supplier = Vantage to see the window denials."))

# ── Page 4: Leadership Analytics ────────────────────────────────────────────
SUP = {"Vantage Oncology Wholesale": RED, "Meridian Specialty Wholesale": BLUE, "OncoSource Distribution": TEAL,
       "Keystone Biopharma Direct": NAVY, "NorthStar Specialty Pharmacy Supply": AMBER}
p4 = [
    text("p4_title", ["# Leadership Analytics — wastage, recovery and vendor performance\n",
                      "Network-wide view for Finance and leadership (read-only, also in Genie One). Trailing 12 months of oncology drug wastage by month, clinic, drug and supplier; "
                      "refund recovery and average days to credit for vendor negotiations."], (0, 0, 12, 2)),
    counter("kpi_total_w", "ds_supplier", "sum(wastage_usd)", "SUM(`wastage_usd`)", "Wastage (12 months)", (0, 2, 3, 3)),
    counter("kpi_rr", "ds_supplier", "measure(Recovery rate)", "MEASURE(`Recovery rate`)", "Refund recovery rate", (3, 2, 3, 3), fmt=PCT),
    counter("kpi_lost", "ds_supplier", "measure(Lost credit)", "MEASURE(`Lost credit`)", "Credit lost (denied + missed)", (6, 2, 3, 3)),
    counter("kpi_dtc2", "ds_claims", "avg(days_to_credit)", "AVG(`days_to_credit`)", "Avg days to credit", (9, 2, 3, 3),
            fmt={"type": "number-plain", "decimalPlaces": {"type": "max", "places": 0}}),
    bar("w_month_sup", "ds_wastage", ("monthly(wastage_date)", 'DATE_TRUNC("MONTH", `wastage_date`)', "Month"),
        ("sum(wastage_cost_usd)", "SUM(`wastage_cost_usd`)", "Wastage $"), ("supplier_name", "`supplier_name`", "Supplier"),
        "Wastage $ by month and supplier", (0, 5, 12, 6), mappings=SUP, yfmt=USD),
    bar("w_clinic", "ds_wastage", ("sum(wastage_cost_usd)", "SUM(`wastage_cost_usd`)", "Wastage $"), ("clinic_name", "`clinic_name`", "Clinic"),
        ("clinic_group", "`clinic_group`", "Clinics"), "Wastage $ by clinic", (0, 11, 6, 6), horizontal=True, mappings=GROUP, xfmt=USD, sort={"by": "value"}),
    bar("w_drug", "ds_wastage", ("sum(wastage_cost_usd)", "SUM(`wastage_cost_usd`)", "Wastage $"), ("drug_name", "`drug_name`", "Drug"),
        None, "Top wasted drugs ($)", (6, 11, 6, 6), horizontal=True, xfmt=USD, sort={"by": "value"}),
]
sc = W("scorecard", "ds_supplier", [("supplier_name", "`supplier_name`"), ("sum(wastage_usd)", "SUM(`wastage_usd`)"),
                                    ("sum(claimable_usd)", "SUM(`claimable_usd`)"), ("sum(claimed_usd)", "SUM(`claimed_usd`)"),
                                    ("sum(credited_usd)", "SUM(`credited_usd`)"), ("measure(Recovery rate)", "MEASURE(`Recovery rate`)"),
                                    ("sum(denial_count)", "SUM(`denial_count`)"), ("measure(Lost credit)", "MEASURE(`Lost credit`)")],
       {"version": 2, "widgetType": "table", "frame": frame("Supplier scorecard"), "encodings": {"columns": [
           {"fieldName": "supplier_name", "displayName": "Supplier"}, {"fieldName": "sum(wastage_usd)", "displayName": "Wastage $", "format": USD0},
           {"fieldName": "sum(claimable_usd)", "displayName": "Claimable $", "format": USD0}, {"fieldName": "sum(claimed_usd)", "displayName": "Claimed $", "format": USD0},
           {"fieldName": "sum(credited_usd)", "displayName": "Credited $", "format": USD0},
           {"fieldName": "measure(Recovery rate)", "displayName": "Recovery %", "format": PCT},
           {"fieldName": "sum(denial_count)", "displayName": "Denials"}, {"fieldName": "measure(Lost credit)", "displayName": "Lost credit $", "format": USD0}]}},
       (0, 17, 12, 5))
p4.append(sc)


# ── Global filters ─────────────────────────────────────────────────────────
def gfilter(name, field, dss, title, pos, wtype="filter-multi-select"):
    queries, fields = [], []
    for ds, col in dss:
        qn = f"{name}_{ds}"
        queries.append({"name": qn, "query": {"datasetName": ds, "fields": [{"name": col, "expression": f"`{col}`"}], "disaggregated": False}})
        fields.append({"fieldName": col, "queryName": qn, "displayName": title})
    return {"widget": {"name": name, "queries": queries, "spec": {"version": 2, "widgetType": wtype, "encodings": {"fields": fields}, "frame": frame(title)}},
            "position": dict(zip(["x", "y", "width", "height"], pos))}


filters = [
    gfilter("f_clinic", "clinic_name", [("ds_inventory", "clinic_name"), ("ds_transfers", "clinic_name"), ("ds_wastage", "clinic_name"), ("ds_claims", "clinic_name"), ("ds_review_queue", "clinic_name"), ("ds_denials", "clinic_name")], "Clinic", (0, 0, 2, 2)),
    gfilter("f_drug", "drug_name", [("ds_inventory", "drug_name"), ("ds_transfers", "drug_name"), ("ds_wastage", "drug_name"), ("ds_claims", "drug_name"), ("ds_review_queue", "drug_name"), ("ds_denials", "drug_name")], "Drug", (0, 2, 2, 2)),
    gfilter("f_supplier", "supplier_name", [("ds_inventory", "supplier_name"), ("ds_wastage", "supplier_name"), ("ds_claims", "supplier_name"), ("ds_supplier", "supplier_name"), ("ds_review_queue", "supplier_name"), ("ds_denials", "supplier_name")], "Supplier", (0, 4, 2, 2)),
    gfilter("f_date", "date", [("ds_wastage", "wastage_date"), ("ds_claims", "created_date"), ("ds_review_queue", "wastage_date"), ("ds_denials", "created_date")], "Wastage / claim date", (0, 6, 2, 2), wtype="filter-date-range-picker"),
]

dash = {
    "datasets": datasets,
    "pages": [
        {"name": "expiring_soon", "displayName": "Expiring Soon", "pageType": "PAGE_TYPE_CANVAS", "layoutVersion": "GRID_V1", "layout": p1},
        {"name": "wastage_review", "displayName": "Wastage Log Review", "pageType": "PAGE_TYPE_CANVAS", "layoutVersion": "GRID_V1", "layout": p2},
        {"name": "refund_claims", "displayName": "Refund Claims", "pageType": "PAGE_TYPE_CANVAS", "layoutVersion": "GRID_V1", "layout": p3},
        {"name": "leadership", "displayName": "Leadership Analytics", "pageType": "PAGE_TYPE_CANVAS", "layoutVersion": "GRID_V1", "layout": p4},
        {"name": "filters", "displayName": "Filters", "pageType": "PAGE_TYPE_GLOBAL_FILTERS", "layoutVersion": "GRID_V1", "layout": filters},
    ],
    "uiSettings": {"theme": {
        "canvasBackgroundColor": {"light": "#F5F7FB", "dark": "#0F1419"}, "widgetBackgroundColor": {"light": "#FFFFFF", "dark": "#161B22"},
        "widgetBorderColor": {"light": "#FFFFFF", "dark": "#161B22"}, "fontColor": {"light": "#1F2530", "dark": "#E8ECF0"},
        "selectionColor": {"light": "#328CC1", "dark": "#8ACAFF"},
        "visualizationColors": [NAVY, BLUE, TEAL, AMBER, RED, "#8E6C8A", "#5B8C5A", GREY], "widgetHeaderAlignment": "LEFT"}},
}
if GENIE_ID:
    dash["uiSettings"]["genieSpace"] = {"isEnabled": True, "overrideId": GENIE_ID, "enablementMode": "ENABLED"}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dashboard.json")
json.dump(dash, open(out, "w"), indent=1)
print("wrote", out)
