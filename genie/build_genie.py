"""Builds genie/genie_agent.json (serialized_space v2) — spec: specifications/04-ai-bi.md § A."""
import json, os, uuid

C = "solution_builder.demo_oncology_waste_refunds_1376bb"
VOL = "/Volumes/solution_builder/demo_oncology_waste_refunds_1376bb/oncology_documents_1376bb"


def ids(n):
    return sorted(uuid.uuid4().hex for _ in range(n))


cat = lambda *cols: [{"column_name": c, "enable_entity_matching": True, "enable_format_assistance": True} for c in cols]
tables = {
    "gold_wastage": ("One row per expired / wasted oncology drug log (12 months) with clinic, drug, supplier, applicable refund policy, filing deadline and claim outcome.",
                     cat("clinic_name", "drug_name", "supplier_name", "reason", "log_status", "claim_status", "source_system")),
    "gold_refund_claims": ("Supplier refund / credit claims: Draft → Submitted → Approved → Credited / Denied, with amounts, dates, denial reason and policy revision applied.",
                           cat("clinic_name", "drug_name", "supplier_name", "status", "denial_reason")),
    "gold_inventory_expiry": ("Current on-hand inventory lots with days_to_expiry, 30/60/90 expiry bucket, projected use before expiry and surplus value.",
                              cat("clinic_name", "drug_name", "supplier_name", "expiry_bucket")),
    "gold_transfer_candidates": ("Recommended inter-clinic transfers for lots expiring within 90 days that the holding clinic will not use in time; priority_rank 1 = transfer first.",
                                 cat("from_clinic_name", "to_clinic_name", "drug_name")),
    "gold_supplier_performance": ("Supplier × month refund performance: wastage, claimable, claimed, credited, denied, missed, outstanding $ and avg days to credit.",
                                  cat("supplier_name")),
    "raw_refund_policies": ("Supplier returns & credit policy terms by revision (filing window days, credit %, partial-vial eligibility). policy_document = PDF in the documents volume.", []),
    "raw_clinics": ("The 12 Horizon clinics with in-clinic pharmacies (region, city).", cat("clinic_name", "region")),
    "raw_drugs": ("Oncology drug reference: NDC, brand/generic name, infusion vs oral, unit cost, primary supplier.", cat("drug_name", "generic_name")),
    "raw_suppliers": ("Suppliers / wholesalers receiving refund claims.", cat("supplier_name")),
}
data_sources = {
    "tables": sorted([{"identifier": f"{C}.{t}", "description": [d], **({"column_configs": sorted(cc, key=lambda x: x["column_name"])} if cc else {})}
                      for t, (d, cc) in tables.items()], key=lambda x: x["identifier"]),
    "volumes": [{"path": VOL, "description": [
        "Supplier Returns & Credit Policies (Vantage rev. 3 and rev. 4, Meridian, OncoSource, Keystone, NorthStar), Horizon SOPs PHM-114 (wastage logging) and PHM-121 "
        "(inter-clinic transfer), and the Q3 2026 Supplier Performance Review memo (PDF). Use them for WHY / what-does-the-policy-say / procedure questions, not for numbers. "
        "Cite the file you used by name. Key document: Vantage_Returns_Credit_Policy_rev4.pdf (effective 2026-09-01: 30-day filing window, partial vials not creditable)."]}],
}

questions = [
    "How much inventory expires in the next 30, 60 and 90 days by clinic?",
    "Which near-expiry drugs should we transfer first, and to which clinic?",
    "Which clinics log expired drugs late, and how many logs are pending review?",
    "What is the refund recovery rate by supplier before and since September 1?",
    "Why are so many Vantage claims being denied?",
    "Which unclaimed wastage logs will miss a supplier filing window in the next 7 days?",
    "What are the top 10 wasted drugs by dollars this year?",
]
qids = ids(len(questions))
sqls = [
    (questions[1], f"""SELECT priority_rank, drug_name, lot_number, expiration_date, days_to_expiry, from_clinic_name, to_clinic_name, transfer_units, transfer_value_usd
FROM {C}.gold_transfer_candidates ORDER BY priority_rank"""),
    (questions[3], f"""SELECT supplier_name, IF(month >= DATE'2026-09-01', 'Since 2026-09-01', 'Before 2026-09-01') AS period,
  ROUND(SUM(credited_usd) / NULLIF(SUM(credited_usd) + SUM(denied_usd) + SUM(missed_usd), 0), 3) AS recovery_rate,
  ROUND(SUM(credited_usd)) AS credited_usd, ROUND(SUM(denied_usd)) AS denied_usd, ROUND(SUM(missed_usd)) AS missed_usd
FROM {C}.gold_supplier_performance WHERE month < DATE'2026-12-01' GROUP BY ALL ORDER BY supplier_name, period"""),
    (questions[5], f"""SELECT wastage_id, clinic_name, drug_name, supplier_name, lot_number, expiration_date, filing_deadline, claimable_amount_usd, policy_id
FROM {C}.gold_wastage
WHERE is_claimable AND claim_status = 'No claim' AND filing_deadline BETWEEN DATE'2026-12-16' AND DATE'2026-12-23'
ORDER BY filing_deadline, claimable_amount_usd DESC"""),
]
iids = ids(len(sqls) + 1)
instr = [
    "You support Maya Patel, Pharmacy Operations Manager at Horizon Community Oncology Network (12 clinics with in-clinic pharmacies). Today is 2026-12-16.",
    "WHAT HAPPENED: oncology drug wastage spiked in Oct–Nov 2026 (~3x the ~$95K/month baseline), driven by expired Keytruda / Opdivo / Darzalex (supplied by Vantage Oncology Wholesale) at Riverside and Lakeview, "
    "which log expired drugs ~23 days after expiration vs ~4 days elsewhere. Since 2026-09-01 Vantage refund recovery collapsed.",
    "ROUTING: numbers, counts, totals and lists come from the tables. Policy, procedure and WHY questions (e.g. why claims are denied, filing windows, transfer rules) come from the documents volume — cite the file name. "
    "For 'why are Vantage claims denied', combine both: denial reasons and late logging from the tables, plus the rule change in Vantage_Returns_Credit_Policy_rev4.pdf.",
    "DEFINITIONS: recovery rate = credited $ / (credited + denied + never-claimed claimable $), claims still in flight excluded. Outstanding = claims with status Submitted or Approved. "
    "Late log = days_expiry_to_log > 14. Expiring windows are cumulative: ≤30, ≤60, ≤90 days_to_expiry in gold_inventory_expiry. Transfer priority = gold_transfer_candidates.priority_rank.",
    "Always express money in USD and name clinics, drugs and suppliers by name. Keep answers short and action-oriented.",
]
space = {
    "version": 2,
    "config": {"sample_questions": [{"id": i, "question": [q]} for i, q in zip(qids, questions)]},
    "data_sources": data_sources,
    "instructions": {
        "text_instructions": [{"id": iids[0], "content": instr}],
        "example_question_sqls": sorted([{"id": i, "question": [q], "sql": [s]} for i, (q, s) in zip(iids[1:], sqls)], key=lambda x: x["id"]),
    },
}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "genie_agent.json")
json.dump(space, open(out, "w"), indent=1)
print("wrote", out)
