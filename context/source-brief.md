# User's original brief (verbatim — authoritative source of intent)

> This is exactly what the user provided, captured unaltered. Treat it
> as the source of truth for the demo's intent. Preserve its specifics
> (names, numbers, entities, requirements, phrasing) end-to-end; do not
> dilute them into a shorter summary.

Industry / org
Healthcare provider. A community oncology network with many clinics and in-clinic pharmacies that dispense high-cost cancer drugs, such as infusion and oral oncology drugs.
Business problem
Expensive oncology drugs sometimes expire on the shelf before they're used. When that happens, clinic or pharmacy staff have to record the expired drug and report it to the supplier or wholesaler to request a credit or refund. Today this is tracked by hand in SharePoint lists and spreadsheets. As a result:
Expired drugs are logged inconsistently, or late
Refund claims are missed or delayed, so money is lost
There's no early warning for drugs that are about to expire, so they can't be used first or moved to another clinic
There's no network-wide view of wastage by drug, clinic or supplier for vendor negotiations
Goal
Replace SharePoint with an operational app where staff can:
See inventory that is close to expiring, so it can be used or moved first
Log expired or wasted drugs quickly at the point of discovery
Submit and track supplier refund claims through to payment
Give leadership analytics on wastage, refunds recovered and vendor performance
Users and roles
Pharmacist / pharmacy technician (clinic level): views their clinic's inventory and expiry alerts, logs expired or wasted drugs, and moves drugs between clinics
Pharmacy operations manager (network level): reviews and approves wastage logs, creates and tracks refund claims, and sees all clinics
Finance / leadership (read-only): dashboards on wastage cost, refunds recovered and outstanding, and supplier trends
Admin: manages reference data (drugs, clinics, suppliers, refund policies)
App screens
Expiring Soon dashboard: inventory lots expiring in 30, 60 or 90 days, filterable by clinic and drug, with an action to "transfer to another clinic"
Log expired / wasted drug form: clinic, drug (NDC), lot number, expiration date, quantity, unit cost, reason (expired, damaged, partial-vial waste, recall), photo or notes, logged by
Refund claims tracker: claim status flow Draft → Submitted → Approved → Credited / Denied, with supplier, claim amount, credited amount and dates
Inter-clinic transfer request: move near-expiry stock to a clinic with demand
Analytics: wastage dollars by month, clinic, drug and supplier; refund recovery rate; average days to credit; top wasted drugs
