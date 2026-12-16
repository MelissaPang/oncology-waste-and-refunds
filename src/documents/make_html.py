"""Writes the demo's policy / SOP / review documents as HTML (converted to PDF by pdf_generator.py)."""
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "html")
os.makedirs(OUT, exist_ok=True)
CSS = """<style>body{font-family:Helvetica,Arial,sans-serif;font-size:11pt;color:#1f2530;margin:40px}
h1{color:#0B3C5D;font-size:20pt;margin-bottom:4px}h2{color:#328CC1;font-size:13pt;margin-top:22px;border-bottom:1px solid #ccd;padding-bottom:3px}
.meta{color:#555;font-size:9.5pt;margin-bottom:16px}table{border-collapse:collapse;width:100%;margin:8px 0}
td,th{border:1px solid #bbc;padding:5px 7px;font-size:10pt;text-align:left}th{background:#EEF3F8}
.box{background:#FFF4E5;border-left:4px solid #D9534F;padding:10px 14px;margin:12px 0}</style>"""


def doc(fname, title, meta, body):
    with open(os.path.join(OUT, fname + ".html"), "w") as f:
        f.write(f"<html><head><meta charset='utf-8'>{CSS}</head><body><h1>{title}</h1><div class='meta'>{meta}</div>{body}</body></html>")


def supplier_policy(fname, sup, sid, pid, rev, eff, window, credit, partial, damaged, extra="", prev=""):
    doc(fname, f"{sup} — Returns &amp; Credit Policy",
        f"Policy {pid} · Revision {rev} · Effective {eff} · Supplier ID {sid} · Applies to: Horizon Community Oncology Network (all 12 clinic pharmacies)",
        f"""{extra}
<h2>1. Summary of credit terms</h2>
<table><tr><th>Term</th><th>Value</th></tr>
<tr><td>Claim filing window — expired product</td><td><b>{window} calendar days after the expiration date</b></td></tr>
<tr><td>Credit for unopened expired product</td><td>{credit}% of acquisition cost</td></tr>
<tr><td>Partial-vial waste</td><td>{partial}</td></tr>
<tr><td>Damaged product</td><td>{damaged}</td></tr>
<tr><td>Recalled product</td><td>100% credit, no filing window (follow recall notice instructions)</td></tr>
<tr><td>Typical time to credit after approval</td><td>{'45–70 days' if sid == 'SUP-03' else '18–40 days'}</td></tr></table>
{prev}
<h2>2. Eligibility</h2>
<p>Credit applies only to product purchased directly from {sup} and stored according to the manufacturer's labeling. Product must be returned
or destroyed per the Return Goods Authorization (RGA) instructions. Claims filed after the filing window are <b>denied with reason
"Filed outside return window"</b> and cannot be resubmitted.</p>
<h2>3. Required documentation</h2>
<ul><li>NDC and lot number for every unit claimed (claims missing a lot number are denied: "Missing lot documentation")</li>
<li>Expiration date, quantity and unit acquisition cost</li><li>Invoice or proof of purchase from {sup}</li>
<li>Clinic name and DEA / ship-to account number</li><li>For damaged product: photo and receiving report</li></ul>
<h2>4. Claim process</h2>
<ol><li>Clinic pharmacy records the expired or wasted product at discovery.</li><li>Network pharmacy operations drafts the claim and submits it through the {sup} credit portal.</li>
<li>{sup} reviews and approves or denies within 5–15 business days.</li><li>Approved credits are issued as a memo against the next invoice.</li></ol>
<h2>5. Contact</h2><p>Credits &amp; returns desk — see supplier portal. This policy supersedes all prior revisions.</p>""")


supplier_policy("Vantage_Returns_Credit_Policy_rev4", "Vantage Oncology Wholesale", "SUP-03", "RCP-VAN-2026", 4, "2026-09-01", 30, 80,
                "<b>Not eligible for credit</b> (changed in rev. 4; previously 50%)", "Not eligible",
                extra="""<div class='box'><b>What changed in revision 4 (effective 2026-09-01):</b><br>
1. Claims for expired product must be submitted within <b>30 calendar days of the expiration date</b> (previously 90 days under rev. 3).<br>
2. <b>Partial-vial waste is no longer eligible for credit</b> (previously 50% credit).<br>
3. Credit for unopened expired product remains 80% of acquisition cost; recalled product remains 100%.<br>
Claims for product expiring on or after 2026-09-01 are evaluated under revision 4. Notice of this change was posted on the Vantage customer portal on 2026-08-12.</div>""")
supplier_policy("Vantage_Returns_Credit_Policy_rev3", "Vantage Oncology Wholesale", "SUP-03", "RCP-VAN-2025", 3, "2025-01-01 (superseded 2026-09-01 by rev. 4)", 90, 80,
                "50% of acquisition cost of the discarded fraction", "Not eligible",
                extra="<div class='box'>SUPERSEDED: this revision applies only to product that expired before 2026-09-01. See RCP-VAN-2026 revision 4.</div>")
supplier_policy("Meridian_Returns_Credit_Policy", "Meridian Specialty Wholesale", "SUP-01", "RCP-MER-2026", 2, "2026-01-01", 120, 100, "Not eligible", "Not eligible")
supplier_policy("OncoSource_Returns_Credit_Policy", "OncoSource Distribution", "SUP-02", "RCP-ONS-2025", 3, "2025-07-01", 90, 90, "Not eligible", "Not eligible")
supplier_policy("Keystone_Biopharma_Direct_Returns_Policy", "Keystone Biopharma Direct", "SUP-04", "RCP-KEY-2026", 1, "2026-03-15", 180, 100,
                "50% of acquisition cost of the discarded fraction", "100% credit for shipping damage reported within 5 days of receipt (photo required)")
supplier_policy("NorthStar_Returns_Credit_Policy", "NorthStar Specialty Pharmacy Supply", "SUP-05", "RCP-NST-2025", 2, "2025-10-01", 60, 85, "Not eligible", "Not eligible")

doc("Horizon_SOP_Drug_Wastage_Logging", "SOP PHM-114 — Logging Expired &amp; Wasted Oncology Drugs",
    "Horizon Community Oncology Network · Pharmacy Operations · Revision 3 · Effective 2026-01-15 · Owner: Maya Patel, Pharmacy Operations Manager",
    """<div class='box'><b>Key rule:</b> every expired, damaged, recalled or partially-wasted oncology drug must be logged <b>within 2 business days of discovery</b>,
and expired stock must be checked weekly so it is discovered no later than 7 days after its expiration date. Several supplier filing windows are as short as 30 days after expiration (Vantage Oncology Wholesale, rev. 4).</div>
<h2>1. Scope</h2><p>All 12 clinic pharmacies; all infusion and oral oncology drugs. Applies to pharmacists and pharmacy technicians.</p>
<h2>2. Required fields (Log expired / wasted drug form)</h2>
<table><tr><th>Field</th><th>Notes</th></tr><tr><td>Clinic</td><td>Clinic where the product was discovered</td></tr>
<tr><td>Drug (NDC)</td><td>11-digit NDC from the carton</td></tr><tr><td>Lot number</td><td>Mandatory — claims without a lot number are denied</td></tr>
<tr><td>Expiration date</td><td>From the vial / carton</td></tr><tr><td>Quantity</td><td>Units, or fraction of vial for partial-vial waste</td></tr>
<tr><td>Unit cost</td><td>Acquisition cost from the invoice</td></tr><tr><td>Reason</td><td>expired, damaged, partial-vial waste, recall</td></tr>
<tr><td>Photo or notes</td><td>Photo mandatory for damaged product</td></tr><tr><td>Logged by</td><td>Name and role</td></tr></table>
<h2>3. Review and approval</h2><p>The Pharmacy Operations Manager reviews and approves each log within 5 business days and drafts the supplier refund claim the same week.
Claims move through Draft → Submitted → Approved → Credited / Denied and are tracked to payment.</p>
<h2>4. Prevention</h2><p>Use first-expiry-first-out (FEFO) rotation. Lots expiring within 90 days with no scheduled patient use must be offered for inter-clinic transfer (SOP PHM-121).</p>""")

doc("Horizon_SOP_Inter_Clinic_Transfer", "SOP PHM-121 — Inter-Clinic Transfer of Near-Expiry Stock",
    "Horizon Community Oncology Network · Pharmacy Operations · Revision 2 · Effective 2026-02-01",
    """<h2>1. When to transfer</h2><p>Any lot expiring within <b>90 days</b> whose quantity exceeds the holding clinic's projected use before expiry must be offered for transfer.
Priority: highest dollar value first, then soonest expiry. Lots expiring within 30 days are transferred only if the destination has a scheduled patient within 14 days.</p>
<h2>2. Choosing the destination</h2><p>Select the clinic with the highest weekly dispensing of the same NDC that can consume the units before expiry.</p>
<h2>3. Handling</h2><ul><li>Biologics (e.g. Keytruda, Opdivo, Darzalex, Yervoy) require validated cold-chain packaging at 2–8&deg;C with a temperature logger.</li>
<li>Oral oncology drugs ship in tamper-evident packaging.</li><li>Transfers are requested by the clinic pharmacist and approved by network pharmacy operations.</li></ul>
<h2>4. Status flow</h2><p>requested → in_transit → received (or cancelled). The receiving clinic confirms receipt the same day.</p>""")

doc("Q3_2026_Supplier_Performance_Review", "Q3 2026 Supplier Performance Review — Refund Recovery",
    "Memo · Prepared by Maya Patel, Pharmacy Operations Manager · 2026-10-20 · Distribution: Finance, Pharmacy Directors",
    """<div class='box'><b>Headline:</b> refund recovery from Vantage Oncology Wholesale fell sharply after 2026-09-01. Vantage published Returns &amp; Credit Policy rev. 4
(30-day filing window, partial vials no longer creditable) via a portal notice on 2026-08-12 only; clinic pharmacies were not informed and continued filing under the old 90-day rules.</div>
<h2>Findings</h2><ul>
<li>Riverside and Lakeview clinics log expired drugs on average more than three weeks after expiration, mostly in spreadsheets, so their Vantage claims miss the 30-day window.</li>
<li>Partial-vial waste claims to Vantage are now automatically denied ("Partial-vial waste not eligible").</li>
<li>Vantage average time to credit is roughly 60+ days, versus about 38 days for other suppliers.</li>
<li>Riverside and Lakeview hold over-stocked Keytruda, Opdivo and Darzalex after the closure of an immunotherapy trial protocol; local demand is low.</li></ul>
<h2>Recommendations</h2><ol><li>Log expired drugs at the point of discovery in one system (replace SharePoint lists and spreadsheets).</li>
<li>Weekly expiry review with 30/60/90-day alerts and transfers to Northgate, Summit Ridge and Brookhaven, which have demand.</li>
<li>Track every claim to credit; escalate Vantage claims open more than 45 days.</li><li>Use network-wide wastage and recovery data in the 2027 Vantage contract negotiation.</li></ol>""")
print("written", len(os.listdir(OUT)))
