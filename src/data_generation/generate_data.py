# Databricks notebook source
"""
Horizon Community Oncology Network — synthetic data generator (raw layer).

Small reference-heavy dataset (< 10K rows/table) → generated locally with
numpy/pandas, written as CSV, uploaded to /Volumes/<cat>/<schema>/raw_data/,
then loaded into Delta raw_* tables + gold_* CTAS by build_tables.sql.

Story (see specifications/01-lakeflow.md):
  * Riverside (CL-02) + Lakeview (CL-03) log expired drugs ~24 days late.
  * Spike: expired Keytruda / Opdivo / Darzalex (Vantage) lots at those two
    clinics, wastage peaking ~4 weeks before NOW, decaying since.
  * Vantage policy rev.4 (2026-09-01): 30-day filing window (was 90), partial
    vials no longer creditable → Vantage recovery collapses.
  * Near-expiry inventory concentrated at Riverside/Lakeview with low local
    demand; Northgate / Summit Ridge / Brookhaven have demand → transfers.
"""
from __future__ import annotations

import os
from datetime import date, timedelta

import numpy as np
import pandas as pd

rng = np.random.default_rng(int(os.environ.get("SEED", "5")))
NOW = date(2026, 12, 16)
START = NOW - timedelta(days=365)
POLICY_CHANGE = date(2026, 9, 1)
SPIKE_PEAK = NOW - timedelta(weeks=4)
# In the bundle job: write CSVs straight to the raw_data volume (widgets).
# Locally: ./out next to this file (then `databricks fs cp` to the volume).
try:
    dbutils.widgets.text("catalog", "", "Catalog")  # noqa: F821
    dbutils.widgets.text("schema", "", "Schema")  # noqa: F821
    OUT = f"/Volumes/{dbutils.widgets.get('catalog')}/{dbutils.widgets.get('schema')}/raw_data"  # noqa: F821
except NameError:
    OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)

# ── Reference data ──────────────────────────────────────────────────────────
clinics = pd.DataFrame([
    ("CL-01", "Northgate", "Columbus", "OH", "Central", 39.9612, -82.9988, 1.4),
    ("CL-02", "Riverside", "Dayton", "OH", "Central", 39.7589, -84.1916, 1.0),
    ("CL-03", "Lakeview", "Cleveland", "OH", "North", 41.4993, -81.6944, 1.1),
    ("CL-04", "Summit Ridge", "Akron", "OH", "North", 41.0814, -81.5190, 1.2),
    ("CL-05", "Maple Grove", "Toledo", "OH", "North", 41.6528, -83.5379, 0.9),
    ("CL-06", "Cedar Point", "Sandusky", "OH", "North", 41.4489, -82.7080, 0.6),
    ("CL-07", "Brookhaven", "Cincinnati", "OH", "South", 39.1031, -84.5120, 1.3),
    ("CL-08", "Oak Hill", "Athens", "OH", "South", 39.3292, -82.1013, 0.6),
    ("CL-09", "Fairview", "Lexington", "KY", "South", 38.0406, -84.5037, 0.9),
    ("CL-10", "Pinecrest", "Fort Wayne", "IN", "West", 41.0793, -85.1394, 0.8),
    ("CL-11", "Willow Creek", "Indianapolis", "IN", "West", 39.7684, -86.1581, 1.2),
    ("CL-12", "Harbor View", "Erie", "PA", "East", 42.1292, -80.0851, 0.7),
], columns=["clinic_id", "clinic_name", "city", "state", "region", "lat", "lng", "size"])
LATE = {"CL-02", "CL-03"}
DEST = {"CL-01", "CL-04", "CL-07"}

suppliers = pd.DataFrame([
    ("SUP-01", "Meridian Specialty Wholesale", "wholesaler", "claims@meridianspecialty.example"),
    ("SUP-02", "OncoSource Distribution", "wholesaler", "returns@oncosource.example"),
    ("SUP-03", "Vantage Oncology Wholesale", "wholesaler", "credits@vantageonc.example"),
    ("SUP-04", "Keystone Biopharma Direct", "manufacturer_direct", "returns@keystonebio.example"),
    ("SUP-05", "NorthStar Specialty Pharmacy Supply", "wholesaler", "rga@northstarsps.example"),
], columns=["supplier_id", "supplier_name", "supplier_type", "claims_contact"])

# ndc, brand, generic, form, package, unit_cost, supplier, class, base weekly usage
drugs = pd.DataFrame([
    ("00006-3026-02", "Keytruda", "pembrolizumab", "infusion", "100 mg/4 mL single-dose vial", 5800, "SUP-03", "PD-1 inhibitor", 3.0),
    ("00003-3774-12", "Opdivo", "nivolumab", "infusion", "240 mg/24 mL single-dose vial", 7100, "SUP-03", "PD-1 inhibitor", 2.0),
    ("57894-0502-05", "Darzalex", "daratumumab", "infusion", "400 mg/20 mL single-dose vial", 7600, "SUP-03", "Anti-CD38 mAb", 1.6),
    ("50242-0917-01", "Tecentriq", "atezolizumab", "infusion", "1200 mg/20 mL single-dose vial", 9800, "SUP-01", "PD-L1 inhibitor", 1.0),
    ("50242-0134-01", "Herceptin", "trastuzumab", "infusion", "150 mg single-dose vial", 4900, "SUP-02", "HER2 mAb", 1.8),
    ("50242-0060-01", "Avastin", "bevacizumab", "infusion", "400 mg/16 mL single-dose vial", 3100, "SUP-02", "VEGF inhibitor", 2.2),
    ("50242-0053-06", "Rituxan", "rituximab", "infusion", "500 mg/50 mL single-dose vial", 4300, "SUP-01", "Anti-CD20 mAb", 1.5),
    ("00310-4611-50", "Imfinzi", "durvalumab", "infusion", "500 mg/10 mL single-dose vial", 4100, "SUP-04", "PD-L1 inhibitor", 1.0),
    ("65597-0406-01", "Enhertu", "fam-trastuzumab deruxtecan", "infusion", "100 mg single-dose vial", 2600, "SUP-04", "HER2 ADC", 1.2),
    ("76075-0102-01", "Kyprolis", "carfilzomib", "infusion", "60 mg single-dose vial", 2400, "SUP-01", "Proteasome inhibitor", 1.0),
    ("63020-0049-01", "Velcade", "bortezomib", "infusion", "3.5 mg single-dose vial", 1700, "SUP-05", "Proteasome inhibitor", 1.4),
    ("00002-7623-01", "Alimta", "pemetrexed", "infusion", "500 mg single-dose vial", 3400, "SUP-02", "Antifolate", 1.3),
    ("68817-0134-50", "Abraxane", "paclitaxel protein-bound", "infusion", "100 mg single-dose vial", 1450, "SUP-05", "Taxane", 1.6),
    ("00003-2327-11", "Yervoy", "ipilimumab", "infusion", "200 mg/40 mL single-dose vial", 16500, "SUP-04", "CTLA-4 inhibitor", 0.3),
    ("00703-4239-01", "Carboplatin", "carboplatin", "infusion", "450 mg/45 mL multi-dose vial", 40, "SUP-05", "Platinum", 9.0),
    ("00703-4767-01", "Paclitaxel", "paclitaxel", "infusion", "300 mg/50 mL multi-dose vial", 60, "SUP-05", "Taxane", 8.0),
    ("00409-0185-01", "Gemcitabine", "gemcitabine", "infusion", "1 g single-dose vial", 55, "SUP-02", "Antimetabolite", 6.0),
    ("00703-3985-01", "Oxaliplatin", "oxaliplatin", "infusion", "100 mg/20 mL single-dose vial", 90, "SUP-01", "Platinum", 5.0),
    ("57962-0140-28", "Imbruvica", "ibrutinib", "oral", "140 mg x 28 tablets", 15900, "SUP-04", "BTK inhibitor", 0.5),
    ("00069-0187-21", "Ibrance", "palbociclib", "oral", "125 mg x 21 capsules", 14800, "SUP-01", "CDK4/6 inhibitor", 0.6),
    ("59572-0425-28", "Revlimid", "lenalidomide", "oral", "25 mg x 28 capsules", 19700, "SUP-03", "Immunomodulator", 0.5),
    ("00469-0125-99", "Xtandi", "enzalutamide", "oral", "40 mg x 120 capsules", 13400, "SUP-02", "Androgen receptor inhibitor", 0.5),
    ("00310-1349-30", "Tagrisso", "osimertinib", "oral", "80 mg x 30 tablets", 17200, "SUP-05", "EGFR inhibitor", 0.4),
    ("00310-0679-60", "Lynparza", "olaparib", "oral", "150 mg x 60 tablets", 15300, "SUP-04", "PARP inhibitor", 0.4),
], columns=["ndc", "drug_name", "generic_name", "drug_form", "package_description",
            "unit_cost_usd", "primary_supplier_id", "therapeutic_class", "base_weekly"])
VANTAGE_SPIKE = ["00006-3026-02", "00003-3774-12", "57894-0502-05"]
DRUG = drugs.set_index("ndc")

policies = pd.DataFrame([
    ("RCP-MER-2026", "SUP-01", 2, "2026-01-01", None, 120, 100, False, 0, False, 100, "Meridian_Returns_Credit_Policy.pdf", True),
    ("RCP-ONS-2025", "SUP-02", 3, "2025-07-01", None, 90, 90, False, 0, False, 100, "OncoSource_Returns_Credit_Policy.pdf", True),
    ("RCP-VAN-2025", "SUP-03", 3, "2025-01-01", "2026-08-31", 90, 80, True, 50, False, 100, "Vantage_Returns_Credit_Policy_rev3.pdf", False),
    ("RCP-VAN-2026", "SUP-03", 4, "2026-09-01", None, 30, 80, False, 0, False, 100, "Vantage_Returns_Credit_Policy_rev4.pdf", True),
    ("RCP-KEY-2026", "SUP-04", 1, "2026-03-15", None, 180, 100, True, 50, True, 100, "Keystone_Biopharma_Direct_Returns_Policy.pdf", True),
    ("RCP-NST-2025", "SUP-05", 2, "2025-10-01", None, 60, 85, False, 0, False, 100, "NorthStar_Returns_Credit_Policy.pdf", True),
], columns=["policy_id", "supplier_id", "revision", "effective_date", "end_date", "filing_window_days",
            "credit_pct_unopened_expired", "partial_vial_creditable", "partial_vial_credit_pct",
            "damaged_creditable", "recall_credit_pct", "policy_document", "is_current"])


def policy_for(sup: str, d: date) -> pd.Series:
    if sup == "SUP-03":
        return policies.iloc[3] if d >= POLICY_CHANGE else policies.iloc[2]
    return policies[(policies.supplier_id == sup) & policies.is_current].iloc[0]


# Staff per clinic
first = ["Aisha", "Ben", "Carla", "Dev", "Elena", "Frank", "Grace", "Hector", "Ivy", "Jamal", "Kim", "Luis",
         "Mona", "Nate", "Olga", "Priya", "Quinn", "Raj", "Sara", "Tom", "Uma", "Victor", "Wendy", "Yusuf"]
last = ["Brooks", "Chen", "Diaz", "Evans", "Fischer", "Gupta", "Hall", "Ito", "Jones", "Khan", "Lopez", "Miller"]
staff = {}
for i, c in enumerate(clinics.clinic_id):
    staff[c] = [(f"{first[(2*i) % 24]} {last[i]}", "pharmacist"), (f"{first[(2*i+1) % 24]} {last[(i+5) % 12]}", "pharmacy_tech"),
                (f"{first[(2*i+7) % 24]} {last[(i+3) % 12]}", "pharmacy_tech")]
MAYA = "Maya Patel"

# ── Weekly dispensing usage (last 26 weeks) ─────────────────────────────────
usage_factor = {}
for c, size in zip(clinics.clinic_id, clinics["size"]):
    for ndc in drugs.ndc:
        f = size * rng.uniform(0.7, 1.3)
        if c in LATE and ndc in VANTAGE_SPIKE + ["59572-0425-28", "00003-2327-11", "57962-0140-28"]:
            f *= 0.12   # trial closed — over-stocked, low local demand
        if c in DEST and ndc in VANTAGE_SPIKE + ["59572-0425-28", "00003-2327-11", "57962-0140-28"]:
            f *= 1.9
        usage_factor[(c, ndc)] = f
rows = []
for w in range(26):
    ws = NOW - timedelta(days=NOW.weekday()) - timedelta(weeks=26 - w)
    for (c, ndc), f in usage_factor.items():
        lam = DRUG.loc[ndc, "base_weekly"] * f
        rows.append((c, ndc, ws.isoformat(), int(rng.poisson(lam))))
usage = pd.DataFrame(rows, columns=["clinic_id", "ndc", "week_start", "units_dispensed"])

# ── Inventory lots (current on-hand) ────────────────────────────────────────
lot_rows = []
lot_seq = [0]


def lot_no(ndc: str) -> str:
    lot_seq[0] += 1
    return f"{DRUG.loc[ndc, 'drug_name'][:2].upper()}{rng.integers(1000, 9999)}{chr(65 + lot_seq[0] % 26)}"


def add_lot(c, ndc, days_left, qty):
    exp = NOW + timedelta(days=int(days_left))
    recv = exp - timedelta(days=int(rng.integers(300, 700)))
    recv = min(recv, NOW - timedelta(days=int(rng.integers(10, 120))))
    cost = round(DRUG.loc[ndc, "unit_cost_usd"] * rng.uniform(0.97, 1.03), 2)
    lot_rows.append((f"INV-{len(lot_rows)+1:06d}", c, ndc, lot_no(ndc), exp.isoformat(), int(qty), cost,
                     recv.isoformat(), DRUG.loc[ndc, "primary_supplier_id"]))


# background: long-dated stock everywhere
for c in clinics.clinic_id:
    for ndc in drugs.ndc:
        for _ in range(rng.integers(3, 6)):
            wk = DRUG.loc[ndc, "base_weekly"] * usage_factor[(c, ndc)]
            add_lot(c, ndc, rng.integers(120, 720), max(1, int(rng.poisson(max(wk * 2, 0.6)))))
# background near-expiry: small, consumable lots at normal clinics
for _ in range(70):
    c = rng.choice([x for x in clinics.clinic_id if x not in LATE])
    ndc = rng.choice(drugs.ndc[(drugs.unit_cost_usd < 5000)].values)
    add_lot(c, ndc, rng.integers(3, 90), rng.integers(1, 3))
# the story lots: over-stocked Vantage / specialty drugs at Riverside & Lakeview
for c, ndc, d, q in [
    ("CL-02", "00006-3026-02", 19, 10), ("CL-03", "00003-3774-12", 26, 6),
    ("CL-03", "57894-0502-05", 41, 8), ("CL-03", "00006-3026-02", 52, 6), ("CL-02", "59572-0425-28", 47, 1),
    ("CL-02", "00003-3774-12", 71, 6), ("CL-02", "57894-0502-05", 83, 5), ("CL-02", "00003-2327-11", 64, 2),
    ("CL-03", "57962-0140-28", 77, 1),
]:
    add_lot(c, ndc, d, q)
inventory = pd.DataFrame(lot_rows, columns=["lot_record_id", "clinic_id", "ndc", "lot_number", "expiration_date",
                                            "quantity_on_hand", "unit_cost_usd", "received_date", "supplier_id"])

# ── Wastage events (12 months) ──────────────────────────────────────────────
REASONS = ["expired", "partial_vial_waste", "damaged", "recall"]
NOTES = {
    "expired": ["Found expired during monthly shelf check", "Expired in fridge B, not rotated", "Lot expired before patient schedule resumed",
                "Expired - overstock from closed trial protocol", "Expired on shelf; discovered at inventory count"],
    "partial_vial_waste": ["Remaining volume after weight-based dose", "Partial vial discarded past beyond-use time",
                           "Dose reduced chair-side; remainder wasted", "Single-dose vial, residual discarded"],
    "damaged": ["Vial cracked on receipt", "Cold chain excursion - temp log 11C", "Carton crushed in shipment", "Dropped during prep"],
    "recall": ["Manufacturer recall notice - lot quarantined", "Supplier recall: particulate matter", "FDA class II recall lot"],
}
ndcs = drugs.ndc.values
cost = drugs.unit_cost_usd.values.astype(float)
w_drug = cost ** -0.85
w_drug /= w_drug.sum()
size = clinics["size"].values / clinics["size"].values.sum()

events = []


def add_event(c, ndc, reason, event_day: date, qty, force_late=None):
    late = c in LATE if force_late is None else force_late
    if reason == "expired":
        delay = max(5, int(rng.normal(24, 8))) if late else max(0, int(rng.normal(4, 2)))
        exp = event_day
        discovered = exp + timedelta(days=max(0, delay - int(rng.integers(0, 3))))
        logged = exp + timedelta(days=delay)
    else:
        exp = event_day + timedelta(days=int(rng.integers(30, 500)))
        discovered = event_day
        logged = discovered + timedelta(days=int(rng.integers(3, 12)) if late else int(rng.integers(0, 3)))
    if logged > NOW:
        return  # not discovered / logged yet
    uc = DRUG.loc[ndc, "unit_cost_usd"] * rng.uniform(0.97, 1.03)
    if reason == "partial_vial_waste":
        frac = rng.uniform(0.15, 0.6)
        wcost = uc * frac
        qty = round(frac, 2)
    else:
        wcost = uc * qty
    p_missing = 0.15 if late else 0.04
    unit_cost = None if rng.random() < p_missing else round(uc, 2)
    lot = None if rng.random() < (0.08 if late else 0.02) else lot_no(ndc)
    who = staff[c][rng.integers(0, 3)]
    if logged < NOW - timedelta(days=30):
        src = rng.choice(["sharepoint_list", "spreadsheet", "pharmacy_system"], p=[0.3, 0.6, 0.1] if late else [0.55, 0.3, 0.15])
    else:
        src = rng.choice(["sharepoint_list", "spreadsheet", "pharmacy_system"], p=[0.4, 0.5, 0.1] if late else [0.5, 0.25, 0.25])
    age = (NOW - logged).days
    if age > (12 if late else 6) or rng.random() < 0.3 and age > 3:
        status, appr_by = ("rejected" if rng.random() < 0.02 else "approved"), MAYA
        appr = logged + timedelta(days=int(rng.integers(1, 9 if late else 4)))
        appr = min(appr, NOW)
    else:
        status, appr_by, appr = "pending_review", None, None
    events.append(dict(
        clinic_id=c, ndc=ndc, lot_number=lot, expiration_date=exp.isoformat(), quantity=qty,
        unit_cost_usd=unit_cost, wastage_cost_usd=round(wcost, 2), reason=reason,
        discovered_date=discovered.isoformat(), logged_date=logged.isoformat(), wastage_date=event_day.isoformat(),
        logged_by=who[0], logged_by_role=who[1], notes=rng.choice(NOTES[reason]),
        photo_attached=bool(rng.random() < (0.85 if reason == "damaged" else 0.15)),
        log_status=status, approved_by=appr_by, approved_date=appr.isoformat() if appr else None, source_system=src,
    ))


# Baseline: ~ $105K / month
TARGET_DAILY = 105000 * 12 / 365
mean_cost = {"expired": (w_drug * cost).sum() * 1.3, "partial_vial_waste": (w_drug * cost).sum() * 0.38,
             "damaged": (w_drug * cost).sum() * 1.0, "recall": (w_drug * cost).sum() * 1.5}
reason_p = np.array([0.62, 0.24, 0.09, 0.05])
mean_evt = sum(reason_p[i] * mean_cost[r] for i, r in enumerate(REASONS))
lam_day = TARGET_DAILY / mean_evt
for d in range(365 + 40):
    day = START - timedelta(days=40) + timedelta(days=d)
    season = 1.0 + 0.12 * np.sin(2 * np.pi * d / 365)
    for _ in range(rng.poisson(lam_day * season)):
        c = clinics.clinic_id.values[rng.choice(12, p=size)]
        r = REASONS[rng.choice(4, p=reason_p)]
        ndc = rng.choice(ndcs, p=w_drug)
        qty = 1 if (r == "partial_vial_waste" or DRUG.loc[ndc, "unit_cost_usd"] > 3000) else int(rng.choice([1, 1, 2, 3, 4]))
        add_event(c, ndc, r, day, qty)

# Spike: expired Vantage IO lots at Riverside + Lakeview, peak at NOW − 4w
spike_days = rng.normal(0, 7, 26)
for off in spike_days:
    day = SPIKE_PEAK + timedelta(days=int(off))
    c = rng.choice(["CL-02", "CL-03"])
    ndc = rng.choice(VANTAGE_SPIKE, p=[0.45, 0.3, 0.25])
    # these have to be logged by now for the story (forced short-ish late delay)
    exp = day
    delay = int(np.clip(rng.normal(22, 5), 12, max(12, (NOW - exp).days)))
    before = len(events)
    add_event(c, ndc, "expired", day, int(rng.choice([1, 1, 2, 2])), force_late=True)
    if len(events) > before:
        ev = events[-1]
        ev["logged_date"] = (exp + timedelta(days=delay)).isoformat()
        ev["discovered_date"] = (exp + timedelta(days=delay - 1)).isoformat()
        if (NOW - (exp + timedelta(days=delay))).days < 12:
            ev.update(log_status="pending_review", approved_by=None, approved_date=None)
# Sep–Oct: Vantage IO lots expiring at the late clinics — logged ~24d late, so
# claims are filed after rev.4's 30-day window → "Filed outside return window"
for _ in range(18):
    day = POLICY_CHANGE + timedelta(days=int(rng.integers(0, 70)))
    add_event(rng.choice(["CL-02", "CL-03"]), "00006-3026-02", "expired", day, 1)
# Earlier Vantage partial-vial habit post-policy change across the network
for _ in range(32):
    day = POLICY_CHANGE + timedelta(days=int(rng.integers(0, (NOW - POLICY_CHANGE).days - 5)))
    c = clinics.clinic_id.values[rng.choice(12, p=size)]
    add_event(c, rng.choice(VANTAGE_SPIKE), "partial_vial_waste", day, 1)

wastage = pd.DataFrame(events)
wastage = wastage[pd.to_datetime(wastage.wastage_date) >= pd.Timestamp(START)]
wastage = wastage.sort_values("logged_date").reset_index(drop=True)
wastage.insert(0, "wastage_id", [f"WL-{i+1:06d}" for i in range(len(wastage))])

# ── Refund claims ───────────────────────────────────────────────────────────
claims = []
for ev in wastage.itertuples():
    sup = DRUG.loc[ev.ndc, "primary_supplier_id"]
    exp = date.fromisoformat(ev.expiration_date)
    event_day = date.fromisoformat(ev.wastage_date)
    pol = policy_for(sup, exp if ev.reason == "expired" else event_day)
    if ev.reason == "expired":
        pct = pol.credit_pct_unopened_expired
    elif ev.reason == "recall":
        pct = pol.recall_credit_pct
    elif ev.reason == "partial_vial_waste":
        pct = pol.partial_vial_credit_pct if pol.partial_vial_creditable else 0
    else:
        pct = 100 if pol.damaged_creditable else 0
    late = ev.clinic_id in LATE
    # Vantage partial vials post-change: staff keep filing out of habit → denied
    ineligible_filed = (sup == "SUP-03" and ev.reason == "partial_vial_waste" and not pol.partial_vial_creditable)
    if pct == 0 and not ineligible_filed:
        continue
    if rng.random() < (0.30 if late else 0.10):
        continue  # missed — never claimed
    logged = date.fromisoformat(ev.logged_date)
    created = logged + timedelta(days=int(rng.integers(5, 18) if late else rng.integers(1, 8)))
    if created > NOW:
        continue
    amount = round(ev.wastage_cost_usd * (pct if pct else 50) / 100, 2)
    submitted = created + timedelta(days=int(rng.integers(1, 6)))
    c = dict(wastage_id=ev.wastage_id, supplier_id=sup, clinic_id=ev.clinic_id, ndc=ev.ndc,
             claim_amount_usd=amount, credited_amount_usd=0.0, status="Draft", created_date=created.isoformat(),
             submitted_date=None, approved_date=None, credited_date=None, denied_date=None, denial_reason=None,
             policy_id=pol.policy_id, created_by=MAYA if rng.random() < 0.6 else ev.logged_by)
    if submitted > NOW:
        claims.append(c)
        continue
    c.update(status="Submitted", submitted_date=submitted.isoformat())
    filed_after = (submitted - exp).days
    reason = None
    if ev.reason == "expired" and filed_after > pol.filing_window_days:
        reason = "Filed outside return window"
    elif ineligible_filed:
        reason = "Partial-vial waste not eligible"
    elif ev.lot_number is None and rng.random() < 0.7:
        reason = "Missing lot documentation"
    elif rng.random() < 0.008:
        reason = "Product not purchased from supplier"
    if reason:
        # portal auto-rejects window violations within days; other denials take review time
        dd = submitted + timedelta(days=int(rng.integers(2, 6) if reason == "Filed outside return window" else rng.integers(7, 25)))
        if dd <= NOW:
            c.update(status="Denied", denied_date=dd.isoformat(), denial_reason=reason)
        claims.append(c)
        continue
    ad = submitted + timedelta(days=int(rng.integers(5, 16)))
    if ad > NOW:
        claims.append(c)
        continue
    c.update(status="Approved", approved_date=ad.isoformat())
    cd = ad + timedelta(days=int(rng.integers(45, 70) if sup == "SUP-03" else rng.integers(18, 40)))
    if cd <= NOW:
        c.update(status="Credited", credited_date=cd.isoformat(), credited_amount_usd=round(amount * rng.uniform(0.96, 1.0), 2))
    claims.append(c)
claims = pd.DataFrame(claims).sort_values("created_date").reset_index(drop=True)
claims.insert(0, "claim_id", [f"RC-{i+1:06d}" for i in range(len(claims))])

# ── Transfer request history ────────────────────────────────────────────────
tr = []
for i in range(180):
    d = START + timedelta(days=int(rng.integers(0, 360)))
    fc, tc = rng.choice([x for x in clinics.clinic_id if x not in LATE], 2, replace=False)
    if rng.random() < 0.05:
        fc = rng.choice(list(LATE))
    ndc = rng.choice(ndcs, p=w_drug)
    q = int(rng.integers(1, 4))
    age = (NOW - d).days
    st = "received" if age > 7 else rng.choice(["requested", "in_transit"])
    if rng.random() < 0.06:
        st = "cancelled"
    tr.append((f"TR-{i+1:05d}", fc, tc, ndc, lot_no(ndc), q, round(q * DRUG.loc[ndc, "unit_cost_usd"], 2),
               rng.choice(staff[fc])[0], d.isoformat(), st,
               (d + timedelta(days=int(rng.integers(1, 4)))).isoformat() if st == "received" else None))
transfers = pd.DataFrame(tr, columns=["transfer_id", "from_clinic_id", "to_clinic_id", "ndc", "lot_number", "quantity",
                                      "value_usd", "requested_by", "requested_date", "status", "received_date"])

# ── Write ───────────────────────────────────────────────────────────────────
for name, df in {
    "clinics": clinics.drop(columns=["size"]), "suppliers": suppliers,
    "drugs": drugs.drop(columns=["base_weekly"]), "refund_policies": policies,
    "inventory_lots": inventory, "dispense_usage": usage, "wastage_events": wastage,
    "refund_claims": claims, "transfer_requests": transfers,
}.items():
    d = os.path.join(OUT, name)
    os.makedirs(d, exist_ok=True)
    df.to_csv(os.path.join(d, f"{name}.csv"), index=False)
    print(f"{name:18s} {len(df):6d}")

w = wastage.copy()
w["m"] = w.wastage_date.str[:7]
print(w.groupby("m").wastage_cost_usd.sum().round(-3))
print("total", round(w.wastage_cost_usd.sum()))
