/**
 * Horizon pharmacy domain queries (Lakebase `app.*`).
 *
 * Read helpers power the screens (Expiring Soon, Log Waste, Wastage Review,
 * Refund Claims, Transfers, Reference Data, Home KPIs). Write helpers are
 * transactional and append to each row's `audit_trail` JSONB so every
 * drawer can render a "who did what" timeline. The agent tools in
 * `agent/wasteops.ts` call the same helpers as the UI.
 *
 * All "days left / days open / window closes in" maths use DEMO_TODAY so the
 * app's numbers line up with the AI/BI dashboard and the Genie agent.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { AppDb } from '../index.js';
import type { AuditEntry, EmailEntry } from '../schema.js';
import { ActionError, DEMO_TODAY, addDays, demoNowIso, type Role } from '../../lib/demo.js';

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];
type Exec = AppDb | Tx;

const TODAY = sql`${DEMO_TODAY}::date`;

async function rows<T>(db: Exec, q: SQL): Promise<T[]> {
  const r = await db.execute(q);
  return r.rows as T[];
}

function inList(values: string[]): SQL {
  return sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );
}

function auditJson(entry: AuditEntry): string {
  return JSON.stringify([entry]);
}

export type Actor = { email: string; role: Role; tool?: string };

function audit(actor: Actor, action: string, notes?: string): AuditEntry {
  return {
    at: demoNowIso(),
    by: actor.email,
    role: actor.role,
    action,
    ...(notes ? { notes } : {}),
    ...(actor.tool ? { tool: actor.tool } : {}),
  };
}

/** Next app-created id, e.g. nextId('refund_claims','claim_id','RC-A',5) → RC-A00001. */
async function nextId(db: Exec, table: string, col: string, prefix: string, width: number): Promise<string> {
  const r = await rows<{ n: number }>(
    db,
    sql`SELECT COALESCE(MAX(substring(${sql.identifier(col)} from ${prefix.length + 1}::int)::int), 0)::int AS n
        FROM ${sql.identifier('app')}.${sql.identifier(table)}
        WHERE ${sql.identifier(col)} LIKE ${prefix + '%'}`,
  );
  const n = (r[0]?.n ?? 0) + 1;
  return `${prefix}${String(n).padStart(width, '0')}`;
}

function assertCanWrite(actor: Actor) {
  if (actor.role === 'finance') {
    throw new ActionError('Finance / leadership is a read-only role — switch role to make changes.', 403);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Reference data
// ═══════════════════════════════════════════════════════════════════════════

export type ClinicRef = { clinic_id: string; clinic_name: string; city: string | null; state: string | null; region: string | null };
export type SupplierRef = { supplier_id: string; supplier_name: string; supplier_type: string | null; claims_contact: string | null };
export type DrugRef = {
  ndc: string; drug_name: string; generic_name: string | null; drug_form: string | null;
  package_description: string | null; unit_cost_usd: number; primary_supplier_id: string | null;
  supplier_name: string | null; therapeutic_class: string | null; audit_trail: AuditEntry[];
};
export type PolicyRef = {
  policy_id: string; supplier_id: string; supplier_name: string | null; revision: number | null;
  effective_date: string | null; end_date: string | null; filing_window_days: number;
  credit_pct_unopened_expired: number | null; partial_vial_creditable: boolean | null;
  partial_vial_credit_pct: number | null; damaged_creditable: boolean | null; recall_credit_pct: number | null;
  policy_document: string | null; is_current: boolean | null; audit_trail: AuditEntry[];
};

export async function referenceData(db: AppDb) {
  const [clinicRows, supplierRows, drugRows, policyRows] = await Promise.all([
    rows<ClinicRef>(db, sql`SELECT clinic_id, clinic_name, city, state, region FROM app.clinics ORDER BY clinic_id`),
    rows<SupplierRef>(db, sql`SELECT supplier_id, supplier_name, supplier_type, claims_contact FROM app.suppliers ORDER BY supplier_id`),
    rows<DrugRef>(
      db,
      sql`SELECT d.ndc, d.drug_name, d.generic_name, d.drug_form, d.package_description, d.unit_cost_usd,
                 d.primary_supplier_id, s.supplier_name, d.therapeutic_class, d.audit_trail
          FROM app.drugs d LEFT JOIN app.suppliers s ON s.supplier_id = d.primary_supplier_id
          ORDER BY d.unit_cost_usd DESC`,
    ),
    rows<PolicyRef>(
      db,
      sql`SELECT p.policy_id, p.supplier_id, s.supplier_name, p.revision, p.effective_date::text AS effective_date,
                 p.end_date::text AS end_date, p.filing_window_days, p.credit_pct_unopened_expired,
                 p.partial_vial_creditable, p.partial_vial_credit_pct, p.damaged_creditable, p.recall_credit_pct,
                 p.policy_document, p.is_current, p.audit_trail
          FROM app.refund_policies p LEFT JOIN app.suppliers s USING (supplier_id)
          ORDER BY p.supplier_id, p.effective_date`,
    ),
  ]);
  return { clinics: clinicRows, suppliers: supplierRows, drugs: drugRows, policies: policyRows };
}

export async function updateDrugUnitCost(db: AppDb, ndc: string, unitCost: number, actor: Actor) {
  if (actor.role !== 'admin') throw new ActionError('Only the Admin role can edit reference data.', 403);
  if (!(unitCost > 0)) throw new ActionError('Unit cost must be a positive number.');
  const r = await rows<{ ndc: string; old: number }>(
    db,
    sql`UPDATE app.drugs d SET unit_cost_usd = ${unitCost},
          audit_trail = d.audit_trail || ${auditJson(audit(actor, 'unit_cost_updated', `Unit cost → $${unitCost.toFixed(2)}`))}::jsonb
        WHERE ndc = ${ndc} RETURNING ndc`,
  );
  if (!r.length) throw new ActionError(`Drug ${ndc} not found`, 404);
  return { ok: true };
}

export async function updatePolicyWindow(db: AppDb, policyId: string, windowDays: number, actor: Actor) {
  if (actor.role !== 'admin') throw new ActionError('Only the Admin role can edit reference data.', 403);
  if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > 730) {
    throw new ActionError('Filing window must be a whole number of days (1–730).');
  }
  const r = await rows<{ policy_id: string }>(
    db,
    sql`UPDATE app.refund_policies p SET filing_window_days = ${windowDays},
          audit_trail = p.audit_trail || ${auditJson(audit(actor, 'filing_window_updated', `Filing window → ${windowDays} days`))}::jsonb
        WHERE policy_id = ${policyId} RETURNING policy_id`,
  );
  if (!r.length) throw new ActionError(`Policy ${policyId} not found`, 404);
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// Policy lookup — which supplier rule applies to a waste event
// ═══════════════════════════════════════════════════════════════════════════

export type PolicyDecision = {
  ndc: string;
  drug_name: string;
  supplier_id: string | null;
  supplier_name: string | null;
  policy_id: string | null;
  revision: number | null;
  filing_window_days: number | null;
  /** Date the filing window is counted from (expiration for expired product, else the waste date). */
  reference_date: string;
  filing_deadline: string | null;
  days_to_deadline: number | null;
  is_claimable: boolean;
  credit_pct: number;
  partial_vial_creditable: boolean;
  unit_cost_usd: number;
  warning: string | null;
};

export async function policyFor(
  db: Exec,
  input: { ndc: string; reason: string; expiration_date: string | null; wastage_date?: string },
): Promise<PolicyDecision> {
  const drug = (
    await rows<{ ndc: string; drug_name: string; unit_cost_usd: number; primary_supplier_id: string | null; supplier_name: string | null }>(
      db,
      sql`SELECT d.ndc, d.drug_name, d.unit_cost_usd, d.primary_supplier_id, s.supplier_name
          FROM app.drugs d LEFT JOIN app.suppliers s ON s.supplier_id = d.primary_supplier_id WHERE d.ndc = ${input.ndc}`,
    )
  )[0];
  if (!drug) throw new ActionError(`Unknown NDC ${input.ndc}`, 404);
  const wastageDate = input.wastage_date ?? DEMO_TODAY;
  const refDate = input.reason === 'expired' && input.expiration_date ? input.expiration_date : wastageDate;
  const pol = (
    await rows<{
      policy_id: string; revision: number | null; filing_window_days: number; credit_pct_unopened_expired: number | null;
      partial_vial_creditable: boolean | null; partial_vial_credit_pct: number | null; damaged_creditable: boolean | null;
      recall_credit_pct: number | null;
    }>(
      db,
      sql`SELECT policy_id, revision, filing_window_days, credit_pct_unopened_expired, partial_vial_creditable,
                 partial_vial_credit_pct, damaged_creditable, recall_credit_pct
          FROM app.refund_policies
          WHERE supplier_id = ${drug.primary_supplier_id}
          ORDER BY (effective_date <= ${refDate}::date AND COALESCE(end_date, '2099-12-31'::date) >= ${refDate}::date) DESC,
                   is_current DESC, effective_date DESC
          LIMIT 1`,
    )
  )[0];
  let creditPct = 0;
  let claimable = false;
  let warning: string | null = null;
  if (pol) {
    switch (input.reason) {
      case 'expired':
        claimable = true;
        creditPct = pol.credit_pct_unopened_expired ?? 100;
        break;
      case 'recall':
        claimable = true;
        creditPct = pol.recall_credit_pct ?? 100;
        break;
      case 'partial_vial_waste':
        claimable = Boolean(pol.partial_vial_creditable);
        creditPct = claimable ? (pol.partial_vial_credit_pct ?? 0) : 0;
        if (!claimable) warning = `Partial-vial waste is not creditable under ${drug.supplier_name ?? 'this supplier'}'s policy ${pol.policy_id} (rev. ${pol.revision}).`;
        break;
      default:
        claimable = Boolean(pol.damaged_creditable);
        creditPct = claimable ? 100 : 0;
        if (!claimable) warning = `Damaged product is not creditable under ${drug.supplier_name ?? 'this supplier'}'s policy — record it for loss tracking only.`;
    }
  } else {
    warning = 'No refund policy on file for this supplier.';
  }
  const deadline = pol ? addDays(refDate, pol.filing_window_days) : null;
  const daysToDeadline = deadline
    ? Math.round((Date.parse(deadline) - Date.parse(DEMO_TODAY)) / 86_400_000)
    : null;
  if (claimable && daysToDeadline !== null && daysToDeadline < 0) {
    warning = `The ${pol!.filing_window_days}-day filing window closed on ${deadline} — this credit can no longer be claimed.`;
    claimable = false;
  }
  return {
    ndc: drug.ndc,
    drug_name: drug.drug_name,
    supplier_id: drug.primary_supplier_id,
    supplier_name: drug.supplier_name,
    policy_id: pol?.policy_id ?? null,
    revision: pol?.revision ?? null,
    filing_window_days: pol?.filing_window_days ?? null,
    reference_date: refDate,
    filing_deadline: deadline,
    days_to_deadline: daysToDeadline,
    is_claimable: claimable,
    credit_pct: creditPct,
    partial_vial_creditable: Boolean(pol?.partial_vial_creditable),
    unit_cost_usd: Number(drug.unit_cost_usd),
    warning,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Home KPIs
// ═══════════════════════════════════════════════════════════════════════════

const AT_RISK = (days: number) => sql`w.is_claimable AND w.claim_id IS NULL AND w.log_status <> 'rejected'
  AND w.filing_deadline BETWEEN ${TODAY} AND ${TODAY} + ${days}::int`;

export async function homeSummary(db: AppDb, clinicId?: string) {
  const lotClinic = clinicId ? sql`AND l.clinic_id = ${clinicId}` : sql``;
  const wClinic = clinicId ? sql`AND w.clinic_id = ${clinicId}` : sql``;
  const cClinic = clinicId ? sql`AND c.clinic_id = ${clinicId}` : sql``;
  const [inv, logs, claims, risk] = await Promise.all([
    rows<{ expiring30_usd: number; expiring30_lots: number }>(
      db,
      sql`SELECT COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd), 0)::float8 AS expiring30_usd,
                 COUNT(*)::int AS expiring30_lots
          FROM app.inventory_lots l
          WHERE l.quantity_on_hand > 0 AND l.expiration_date BETWEEN ${TODAY} AND ${TODAY} + 30 ${lotClinic}`,
    ),
    rows<{ pending_review: number; incomplete: number }>(
      db,
      sql`SELECT COUNT(*) FILTER (WHERE w.log_status = 'pending_review')::int AS pending_review,
                 COUNT(*) FILTER (WHERE (w.lot_number IS NULL OR w.unit_cost_usd IS NULL))::int AS incomplete
          FROM app.wastage_logs w WHERE true ${wClinic}`,
    ),
    rows<{ open_claims_usd: number; open_claims: number; credited_12mo_usd: number }>(
      db,
      sql`SELECT COALESCE(SUM(c.claim_amount_usd) FILTER (WHERE c.status IN ('Draft','Submitted','Approved')), 0)::float8 AS open_claims_usd,
                 COUNT(*) FILTER (WHERE c.status IN ('Draft','Submitted','Approved'))::int AS open_claims,
                 COALESCE(SUM(c.credited_amount_usd) FILTER (WHERE c.status = 'Credited' AND c.credited_date > ${TODAY} - 365), 0)::float8 AS credited_12mo_usd
          FROM app.refund_claims c WHERE true ${cClinic}`,
    ),
    rows<{ at_risk_logs: number; at_risk_usd: number }>(
      db,
      sql`SELECT COUNT(*)::int AS at_risk_logs, COALESCE(SUM(w.claimable_amount_usd), 0)::float8 AS at_risk_usd
          FROM app.wastage_logs w WHERE ${AT_RISK(7)} ${wClinic}`,
    ),
  ]);
  return { ...inv[0], ...logs[0], ...claims[0], ...risk[0], demo_today: DEMO_TODAY };
}

// ═══════════════════════════════════════════════════════════════════════════
// Expiring Soon
// ═══════════════════════════════════════════════════════════════════════════

export type ExpiringLot = {
  lot_record_id: string; clinic_id: string; clinic_name: string; ndc: string; drug_name: string; generic_name: string | null;
  drug_form: string | null; supplier_name: string | null; lot_number: string | null; expiration_date: string; days_left: number;
  quantity_on_hand: number; unit_cost_usd: number; value_at_risk_usd: number; surplus_units: number;
  suggested_clinic_id: string | null; suggested_clinic_name: string | null; suggested_units: number | null;
  transfer_id: string | null;
};

export type TransferCandidateRow = {
  priority_rank: number; lot_record_id: string; ndc: string; drug_name: string | null; drug_form: string | null;
  lot_number: string | null; expiration_date: string | null; days_left: number | null; from_clinic_id: string;
  from_clinic_name: string; to_clinic_id: string; to_clinic_name: string; to_clinic_avg_weekly_usage: number | null;
  surplus_units: number | null; transfer_units: number; unit_cost_usd: number | null; transfer_value_usd: number;
  transfer_id: string | null; transfer_status: string | null;
};

export async function listTransferCandidates(db: Exec, opts: { clinics?: string[]; onlyOpen?: boolean } = {}) {
  const clinicF = opts.clinics?.length ? sql`AND t.from_clinic_id IN (${inList(opts.clinics)})` : sql``;
  const openF = opts.onlyOpen ? sql`AND t.transfer_id IS NULL` : sql``;
  return rows<TransferCandidateRow>(
    db,
    sql`SELECT t.priority_rank, t.lot_record_id, t.ndc, t.drug_name, d.drug_form, t.lot_number,
               t.expiration_date::text AS expiration_date, (t.expiration_date - ${TODAY})::int AS days_left,
               t.from_clinic_id, fc.clinic_name AS from_clinic_name, t.to_clinic_id, tc.clinic_name AS to_clinic_name,
               t.to_clinic_avg_weekly_usage, t.surplus_units, t.transfer_units, t.unit_cost_usd, t.transfer_value_usd,
               t.transfer_id, tr.status AS transfer_status
        FROM app.transfer_candidates t
        JOIN app.clinics fc ON fc.clinic_id = t.from_clinic_id
        JOIN app.clinics tc ON tc.clinic_id = t.to_clinic_id
        LEFT JOIN app.drugs d ON d.ndc = t.ndc
        LEFT JOIN app.transfer_requests tr ON tr.transfer_id = t.transfer_id
        WHERE true ${clinicF} ${openF}
        ORDER BY t.priority_rank`,
  );
}

export async function expiringSoon(db: AppDb, opts: { clinics?: string[]; ndcs?: string[]; window: number }) {
  const window = [30, 60, 90].includes(opts.window) ? opts.window : 90;
  const clinicF = opts.clinics?.length ? sql`AND l.clinic_id IN (${inList(opts.clinics)})` : sql``;
  const drugF = opts.ndcs?.length ? sql`AND l.ndc IN (${inList(opts.ndcs)})` : sql``;
  const base = sql`l.quantity_on_hand > 0 AND l.expiration_date BETWEEN ${TODAY} AND ${TODAY} + 90`;

  const [lots, grid, kpis, candidates] = await Promise.all([
    rows<ExpiringLot>(
      db,
      sql`SELECT l.lot_record_id, l.clinic_id, c.clinic_name, l.ndc, d.drug_name, d.generic_name, d.drug_form,
                 s.supplier_name, l.lot_number, l.expiration_date::text AS expiration_date,
                 (l.expiration_date - ${TODAY})::int AS days_left, l.quantity_on_hand, l.unit_cost_usd,
                 (l.quantity_on_hand * l.unit_cost_usd)::float8 AS value_at_risk_usd, l.surplus_units,
                 t.to_clinic_id AS suggested_clinic_id, tc.clinic_name AS suggested_clinic_name,
                 t.transfer_units AS suggested_units, t.transfer_id
          FROM app.inventory_lots l
          JOIN app.clinics c ON c.clinic_id = l.clinic_id
          JOIN app.drugs d ON d.ndc = l.ndc
          LEFT JOIN app.suppliers s ON s.supplier_id = l.supplier_id
          LEFT JOIN app.transfer_candidates t ON t.lot_record_id = l.lot_record_id
          LEFT JOIN app.clinics tc ON tc.clinic_id = t.to_clinic_id
          WHERE ${base} AND l.expiration_date <= ${TODAY} + ${window}::int ${clinicF} ${drugF}
          ORDER BY (t.to_clinic_id IS NOT NULL AND t.transfer_id IS NULL) DESC, l.expiration_date, value_at_risk_usd DESC
          LIMIT 400`,
    ),
    // Heat grid: every clinic × bucket (drug filter applies, clinic filter is a highlight in the UI).
    rows<{ clinic_id: string; clinic_name: string; b30: number; b60: number; b90: number; lots: number }>(
      db,
      sql`SELECT c.clinic_id, c.clinic_name,
                 COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd) FILTER (WHERE l.expiration_date - ${TODAY} <= 30), 0)::float8 AS b30,
                 COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd) FILTER (WHERE l.expiration_date - ${TODAY} BETWEEN 31 AND 60), 0)::float8 AS b60,
                 COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd) FILTER (WHERE l.expiration_date - ${TODAY} BETWEEN 61 AND 90), 0)::float8 AS b90,
                 COUNT(l.lot_record_id)::int AS lots
          FROM app.clinics c
          LEFT JOIN app.inventory_lots l ON l.clinic_id = c.clinic_id AND ${base} ${drugF}
          GROUP BY c.clinic_id, c.clinic_name
          ORDER BY c.clinic_id`,
    ),
    rows<{ le30: number; le60: number; le90: number }>(
      db,
      sql`SELECT COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd) FILTER (WHERE l.expiration_date - ${TODAY} <= 30), 0)::float8 AS le30,
                 COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd) FILTER (WHERE l.expiration_date - ${TODAY} <= 60), 0)::float8 AS le60,
                 COALESCE(SUM(l.quantity_on_hand * l.unit_cost_usd), 0)::float8 AS le90
          FROM app.inventory_lots l WHERE ${base} ${clinicF} ${drugF}`,
    ),
    listTransferCandidates(db, { clinics: opts.clinics }),
  ]);
  const filteredCandidates = opts.ndcs?.length ? candidates.filter((c) => opts.ndcs!.includes(c.ndc)) : candidates;
  const transferable = filteredCandidates
    .filter((c) => !c.transfer_id)
    .reduce((s, c) => s + Number(c.transfer_value_usd), 0);
  return { window, kpis: { ...kpis[0], transferable_usd: transferable }, grid, lots, candidates: filteredCandidates };
}

// ═══════════════════════════════════════════════════════════════════════════
// Transfers
// ═══════════════════════════════════════════════════════════════════════════

export type TransferRow = {
  transfer_id: string; from_clinic_id: string; from_clinic_name: string; to_clinic_id: string; to_clinic_name: string;
  ndc: string; drug_name: string | null; lot_number: string | null; lot_record_id: string | null; quantity: number;
  value_usd: number; requested_by: string | null; requested_date: string | null; status: string;
  received_date: string | null; cold_chain: boolean; audit_trail: AuditEntry[];
};

export async function listTransfers(db: AppDb, opts: { clinic?: string; status?: string } = {}) {
  const clinicF = opts.clinic ? sql`AND (t.from_clinic_id = ${opts.clinic} OR t.to_clinic_id = ${opts.clinic})` : sql``;
  const statusF = opts.status ? sql`AND t.status = ${opts.status}` : sql``;
  return rows<TransferRow>(
    db,
    sql`SELECT t.transfer_id, t.from_clinic_id, fc.clinic_name AS from_clinic_name, t.to_clinic_id, tc.clinic_name AS to_clinic_name,
               t.ndc, d.drug_name, t.lot_number, t.lot_record_id, t.quantity, t.value_usd, t.requested_by,
               t.requested_date::text AS requested_date, t.status, t.received_date::text AS received_date, t.cold_chain, t.audit_trail
        FROM app.transfer_requests t
        JOIN app.clinics fc ON fc.clinic_id = t.from_clinic_id
        JOIN app.clinics tc ON tc.clinic_id = t.to_clinic_id
        LEFT JOIN app.drugs d ON d.ndc = t.ndc
        WHERE true ${clinicF} ${statusF}
        ORDER BY (t.status IN ('requested','in_transit')) DESC, t.requested_date DESC NULLS LAST, t.transfer_id DESC
        LIMIT 300`,
  );
}

export async function transferDestinations(db: AppDb, ndc: string, excludeClinic?: string) {
  return rows<{ clinic_id: string; clinic_name: string; avg_weekly_usage: number }>(
    db,
    sql`SELECT c.clinic_id, c.clinic_name, COALESCE(dd.avg_weekly_usage, 0)::float8 AS avg_weekly_usage
        FROM app.clinics c LEFT JOIN app.drug_demand dd ON dd.clinic_id = c.clinic_id AND dd.ndc = ${ndc}
        WHERE c.clinic_id <> ${excludeClinic ?? ''}
        ORDER BY avg_weekly_usage DESC, c.clinic_name`,
  );
}

export async function createTransfer(
  db: AppDb,
  input: { lot_record_id: string; to_clinic_id: string; quantity: number; cold_chain: boolean },
  actor: Actor,
) {
  assertCanWrite(actor);
  const run = async (tx: Exec) => {
    const lot = (
      await rows<{ lot_record_id: string; clinic_id: string; ndc: string; lot_number: string | null; quantity_on_hand: number; unit_cost_usd: number; drug_name: string; from_name: string }>(
        tx,
        sql`SELECT l.lot_record_id, l.clinic_id, l.ndc, l.lot_number, l.quantity_on_hand, l.unit_cost_usd, d.drug_name, c.clinic_name AS from_name
            FROM app.inventory_lots l JOIN app.drugs d USING (ndc) JOIN app.clinics c ON c.clinic_id = l.clinic_id
            WHERE l.lot_record_id = ${input.lot_record_id} FOR UPDATE OF l`,
      )
    )[0];
    if (!lot) throw new ActionError(`Lot ${input.lot_record_id} not found`, 404);
    if (lot.clinic_id === input.to_clinic_id) throw new ActionError('Destination must be a different clinic.');
    const qty = Math.floor(input.quantity);
    if (!(qty >= 1)) throw new ActionError('Transfer at least 1 unit.');
    if (qty > lot.quantity_on_hand) throw new ActionError(`Only ${lot.quantity_on_hand} units on hand for lot ${lot.lot_number}.`);
    const open = await rows<{ transfer_id: string }>(
      tx,
      sql`SELECT transfer_id FROM app.transfer_requests WHERE lot_record_id = ${lot.lot_record_id} AND status IN ('requested','in_transit')`,
    );
    if (open.length) throw new ActionError(`Lot ${lot.lot_number} already has an open transfer (${open[0].transfer_id}).`);
    const dest = (await rows<{ clinic_name: string }>(tx, sql`SELECT clinic_name FROM app.clinics WHERE clinic_id = ${input.to_clinic_id}`))[0];
    if (!dest) throw new ActionError(`Clinic ${input.to_clinic_id} not found`, 404);
    const id = await nextId(tx, 'transfer_requests', 'transfer_id', 'TR-A', 4);
    const value = Math.round(qty * Number(lot.unit_cost_usd) * 100) / 100;
    const entry = audit(actor, 'transfer_requested', `${qty} × ${lot.drug_name} lot ${lot.lot_number} · ${lot.from_name} → ${dest.clinic_name}${input.cold_chain ? ' · cold chain (SOP PHM-121)' : ''}`);
    await tx.execute(sql`INSERT INTO app.transfer_requests
        (transfer_id, from_clinic_id, to_clinic_id, ndc, lot_number, lot_record_id, quantity, value_usd, requested_by, requested_date, status, cold_chain, audit_trail)
        VALUES (${id}, ${lot.clinic_id}, ${input.to_clinic_id}, ${lot.ndc}, ${lot.lot_number}, ${lot.lot_record_id}, ${qty}, ${value},
                ${actor.email}, ${TODAY}, 'requested', ${input.cold_chain}, ${auditJson(entry)}::jsonb)`);
    await tx.execute(sql`UPDATE app.transfer_candidates SET transfer_id = ${id} WHERE lot_record_id = ${lot.lot_record_id} AND transfer_id IS NULL`);
    return {
      transfer_id: id, drug_name: lot.drug_name, lot_number: lot.lot_number, from_clinic: lot.from_name,
      to_clinic: dest.clinic_name, quantity: qty, value_usd: value, status: 'requested',
    };
  };
  return (db as AppDb).transaction((tx) => run(tx));
}

export async function transferAction(db: AppDb, id: string, action: 'ship' | 'receive' | 'cancel', actor: Actor) {
  assertCanWrite(actor);
  return db.transaction(async (tx) => {
    const t = (
      await rows<{ transfer_id: string; status: string; lot_record_id: string | null; to_clinic_id: string; quantity: number }>(
        tx,
        sql`SELECT transfer_id, status, lot_record_id, to_clinic_id, quantity FROM app.transfer_requests WHERE transfer_id = ${id} FOR UPDATE`,
      )
    )[0];
    if (!t) throw new ActionError(`Transfer ${id} not found`, 404);
    const allowed: Record<typeof action, string[]> = { ship: ['requested'], receive: ['in_transit'], cancel: ['requested', 'in_transit'] };
    if (!allowed[action].includes(t.status)) throw new ActionError(`Cannot ${action} a transfer that is ${t.status}.`);
    if (action === 'ship' && actor.role === 'pharmacist') throw new ActionError('Network ops (manager) approves and ships transfers.', 403);
    const next = action === 'ship' ? 'in_transit' : action === 'receive' ? 'received' : 'cancelled';
    const entry = audit(actor, action === 'ship' ? 'approved_shipped' : action === 'receive' ? 'received' : 'cancelled');
    await tx.execute(sql`UPDATE app.transfer_requests SET status = ${next},
        received_date = ${action === 'receive' ? sql`${TODAY}` : sql`received_date`},
        audit_trail = audit_trail || ${auditJson(entry)}::jsonb WHERE transfer_id = ${id}`);
    if (action === 'cancel') {
      await tx.execute(sql`UPDATE app.transfer_candidates SET transfer_id = NULL WHERE transfer_id = ${id}`);
    }
    if (action === 'receive' && t.lot_record_id) {
      // Move on-hand stock: decrement the source lot, add a lot record at the destination.
      const src = (
        await rows<{ clinic_id: string; ndc: string; lot_number: string | null; expiration_date: string; unit_cost_usd: number; supplier_id: string | null }>(
          tx,
          sql`UPDATE app.inventory_lots SET quantity_on_hand = GREATEST(0, quantity_on_hand - ${t.quantity}),
                surplus_units = GREATEST(0, surplus_units - ${t.quantity})
              WHERE lot_record_id = ${t.lot_record_id}
              RETURNING clinic_id, ndc, lot_number, expiration_date::text AS expiration_date, unit_cost_usd, supplier_id`,
        )
      )[0];
      if (src) {
        const destId = `${t.lot_record_id}-${t.to_clinic_id}`;
        await tx.execute(sql`INSERT INTO app.inventory_lots
            (lot_record_id, clinic_id, ndc, lot_number, expiration_date, quantity_on_hand, unit_cost_usd, supplier_id, avg_weekly_usage, surplus_units)
            VALUES (${destId}, ${t.to_clinic_id}, ${src.ndc}, ${src.lot_number}, ${src.expiration_date}::date, ${t.quantity}, ${src.unit_cost_usd}, ${src.supplier_id},
                    (SELECT avg_weekly_usage FROM app.drug_demand WHERE clinic_id = ${t.to_clinic_id} AND ndc = ${src.ndc}), 0)
            ON CONFLICT (lot_record_id) DO UPDATE SET quantity_on_hand = app.inventory_lots.quantity_on_hand + EXCLUDED.quantity_on_hand`);
      }
    }
    return { transfer_id: id, status: next };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Wastage logs
// ═══════════════════════════════════════════════════════════════════════════

export type WastageRow = {
  wastage_id: string; clinic_id: string; clinic_name: string; ndc: string; drug_name: string; supplier_id: string | null;
  supplier_name: string | null; lot_number: string | null; expiration_date: string | null; quantity: number;
  unit_cost_usd: number | null; wastage_cost_usd: number; reason: string; wastage_date: string | null; logged_date: string | null;
  logged_by: string | null; logged_by_role: string | null; log_status: string; source_system: string | null;
  days_late: number | null; is_incomplete: boolean; policy_id: string | null; filing_deadline: string | null;
  deadline_days_left: number | null; is_claimable: boolean; claimable_amount_usd: number; claim_id: string | null;
  claim_status: string; photo_filename: string | null; notes: string | null;
};

const WASTAGE_COLS = sql`w.wastage_id, w.clinic_id, c.clinic_name, w.ndc, d.drug_name, w.supplier_id, s.supplier_name, w.lot_number,
  w.expiration_date::text AS expiration_date, w.quantity, w.unit_cost_usd, w.wastage_cost_usd, w.reason,
  w.wastage_date::text AS wastage_date, w.logged_date::text AS logged_date, w.logged_by, w.logged_by_role, w.log_status,
  w.source_system,
  CASE WHEN w.reason = 'expired' THEN (w.logged_date - w.expiration_date)::int END AS days_late,
  (w.lot_number IS NULL OR w.unit_cost_usd IS NULL) AS is_incomplete,
  w.policy_id, w.filing_deadline::text AS filing_deadline, (w.filing_deadline - ${TODAY})::int AS deadline_days_left,
  w.is_claimable, w.claimable_amount_usd, w.claim_id, w.claim_status, w.photo_filename, w.notes`;
const WASTAGE_FROM = sql`app.wastage_logs w
  JOIN app.clinics c ON c.clinic_id = w.clinic_id
  JOIN app.drugs d ON d.ndc = w.ndc
  LEFT JOIN app.suppliers s ON s.supplier_id = w.supplier_id`;

export async function listWastage(
  db: AppDb,
  opts: { queue?: 'review' | 'all'; clinic?: string; status?: string; loggedBy?: string; limit?: number },
) {
  const f: SQL[] = [];
  if (opts.queue === 'review') {
    f.push(sql`(w.log_status = 'pending_review' OR ((w.lot_number IS NULL OR w.unit_cost_usd IS NULL) AND w.log_status <> 'rejected'))`);
  }
  if (opts.clinic) f.push(sql`w.clinic_id = ${opts.clinic}`);
  if (opts.status) f.push(sql`w.log_status = ${opts.status}`);
  if (opts.loggedBy) f.push(sql`w.wastage_id LIKE 'WL-A%'`);
  const where = f.length ? sql`WHERE ${sql.join(f, sql` AND `)}` : sql``;
  return rows<WastageRow>(
    db,
    sql`SELECT ${WASTAGE_COLS} FROM ${WASTAGE_FROM} ${where}
        ORDER BY (w.log_status = 'pending_review') DESC, w.logged_date DESC NULLS LAST, w.wastage_id DESC
        LIMIT ${Math.min(opts.limit ?? 300, 1000)}`,
  );
}

export async function wastageKpis(db: AppDb, clinic?: string) {
  const wClinic = clinic ? sql`AND w.clinic_id = ${clinic}` : sql``;
  const [k, lateness] = await Promise.all([
    rows<{ pending_review: number; incomplete: number; pending_usd: number; deadline_soon: number }>(
      db,
      sql`SELECT COUNT(*) FILTER (WHERE w.log_status = 'pending_review')::int AS pending_review,
                 COUNT(*) FILTER (WHERE (w.lot_number IS NULL OR w.unit_cost_usd IS NULL))::int AS incomplete,
                 COALESCE(SUM(w.wastage_cost_usd) FILTER (WHERE w.log_status = 'pending_review'), 0)::float8 AS pending_usd,
                 COUNT(*) FILTER (WHERE ${AT_RISK(7)})::int AS deadline_soon
          FROM app.wastage_logs w WHERE true ${wClinic}`,
    ),
    rows<{ clinic_id: string; clinic_name: string; avg_days: number; n: number }>(
      db,
      sql`SELECT w.clinic_id, c.clinic_name, AVG(w.logged_date - w.expiration_date)::float8 AS avg_days, COUNT(*)::int AS n
          FROM app.wastage_logs w JOIN app.clinics c USING (clinic_id)
          WHERE w.reason = 'expired' AND w.logged_date IS NOT NULL AND w.expiration_date IS NOT NULL
          GROUP BY w.clinic_id, c.clinic_name ORDER BY avg_days DESC`,
    ),
  ]);
  const late = lateness.filter((r) => r.avg_days > 14);
  const others = lateness.filter((r) => r.avg_days <= 14);
  const wavg = (xs: typeof lateness) => {
    const n = xs.reduce((s, r) => s + r.n, 0);
    return n ? xs.reduce((s, r) => s + r.avg_days * r.n, 0) / n : null;
  };
  return {
    ...k[0],
    late_clinics: late.map((r) => r.clinic_name),
    late_avg_days: wavg(late),
    others_avg_days: wavg(others),
    by_clinic: lateness,
  };
}

export async function getWastage(db: AppDb, id: string) {
  const r = (
    await rows<WastageRow & { audit_trail: AuditEntry[]; discovered_date: string | null; approved_by: string | null; approved_date: string | null; filing_window_days: number | null; claim_amount_usd: number | null; credited_amount_usd: number | null; denial_reason: string | null }>(
      db,
      sql`SELECT ${WASTAGE_COLS}, w.audit_trail, w.discovered_date::text AS discovered_date, w.approved_by,
                 w.approved_date::text AS approved_date, w.filing_window_days,
                 rc.claim_amount_usd, rc.credited_amount_usd, rc.denial_reason
          FROM ${WASTAGE_FROM} LEFT JOIN app.refund_claims rc ON rc.claim_id = w.claim_id
          WHERE w.wastage_id = ${id}`,
    )
  )[0];
  return r ?? null;
}

export type NewWastageInput = {
  clinic_id: string; ndc: string; lot_number: string | null; expiration_date: string | null; quantity: number;
  unit_cost_usd: number | null; reason: string; notes: string | null; photo_filename: string | null;
};

const REASONS = ['expired', 'damaged', 'partial_vial_waste', 'recall'];

export async function createWastage(db: AppDb, input: NewWastageInput, actor: Actor) {
  assertCanWrite(actor);
  if (!REASONS.includes(input.reason)) throw new ActionError(`Reason must be one of ${REASONS.join(', ')}`);
  if (!(input.quantity > 0)) throw new ActionError('Quantity must be greater than 0.');
  if (input.reason === 'damaged' && !input.photo_filename) throw new ActionError('A photo is required when the reason is "damaged" (SOP PHM-114).');
  if (!input.expiration_date) throw new ActionError('Expiration date is required.');
  return db.transaction(async (tx) => {
    const pol = await policyFor(tx, { ndc: input.ndc, reason: input.reason, expiration_date: input.expiration_date, wastage_date: DEMO_TODAY });
    const unitCost = input.unit_cost_usd ?? pol.unit_cost_usd;
    const cost = Math.round(input.quantity * unitCost * 100) / 100;
    const claimable = pol.is_claimable ? Math.round(((cost * pol.credit_pct) / 100) * 100) / 100 : 0;
    const id = await nextId(tx, 'wastage_logs', 'wastage_id', 'WL-A', 5);
    const wastageDate = input.reason === 'expired' ? input.expiration_date : DEMO_TODAY;
    const entry = audit(
      actor,
      'logged',
      `${input.quantity} × ${pol.drug_name} (${input.reason.replace(/_/g, ' ')}) — $${cost.toFixed(2)}${pol.filing_deadline ? ` · file with ${pol.supplier_name} by ${pol.filing_deadline}` : ''}`,
    );
    await tx.execute(sql`INSERT INTO app.wastage_logs
        (wastage_id, clinic_id, ndc, supplier_id, lot_number, expiration_date, quantity, unit_cost_usd, wastage_cost_usd, reason,
         wastage_date, discovered_date, logged_date, logged_by, logged_by_role, notes, photo_filename, photo_attached, log_status,
         source_system, policy_id, filing_window_days, filing_deadline, is_claimable, claimable_amount_usd, claim_status, audit_trail)
        VALUES (${id}, ${input.clinic_id}, ${input.ndc}, ${pol.supplier_id}, ${input.lot_number}, ${input.expiration_date}::date,
                ${input.quantity}, ${unitCost}, ${cost}, ${input.reason}, ${wastageDate}::date, ${TODAY}, ${TODAY}, ${actor.email},
                ${actor.role}, ${input.notes}, ${input.photo_filename}, ${Boolean(input.photo_filename)}, 'pending_review',
                'horizon_app', ${pol.policy_id}, ${pol.filing_window_days}, ${pol.filing_deadline}::date, ${pol.is_claimable},
                ${claimable}, 'No claim', ${auditJson(entry)}::jsonb)`);
    // Expired stock found on the shelf: take it out of on-hand inventory.
    let inventoryAdjusted: { lot_record_id: string; quantity_on_hand: number } | null = null;
    if (input.lot_number && input.expiration_date && input.expiration_date <= DEMO_TODAY) {
      const adj = await rows<{ lot_record_id: string; quantity_on_hand: number }>(
        tx,
        sql`UPDATE app.inventory_lots SET quantity_on_hand = GREATEST(0, quantity_on_hand - ${Math.ceil(input.quantity)})
            WHERE lot_record_id = (SELECT lot_record_id FROM app.inventory_lots
                                   WHERE clinic_id = ${input.clinic_id} AND ndc = ${input.ndc} AND lot_number = ${input.lot_number} LIMIT 1)
            RETURNING lot_record_id, quantity_on_hand`,
      );
      inventoryAdjusted = adj[0] ?? null;
    }
    return { wastage_id: id, wastage_cost_usd: cost, claimable_amount_usd: claimable, policy: pol, inventory_adjusted: inventoryAdjusted };
  });
}

/** Lots of a drug at a clinic (for the Log Waste lot picker). */
export async function clinicLots(db: AppDb, clinic: string, ndc: string) {
  return rows<{ lot_record_id: string; lot_number: string | null; expiration_date: string; quantity_on_hand: number }>(
    db,
    sql`SELECT lot_record_id, lot_number, expiration_date::text AS expiration_date, quantity_on_hand
        FROM app.inventory_lots WHERE clinic_id = ${clinic} AND ndc = ${ndc} ORDER BY expiration_date`,
  );
}

async function insertDraftClaim(
  tx: Exec,
  w: { wastage_id: string; supplier_id: string | null; clinic_id: string; ndc: string; claimable_amount_usd: number; policy_id: string | null },
  actor: Actor,
  status: 'Draft' | 'Submitted',
  batchId: string | null,
) {
  if (!w.supplier_id) throw new ActionError(`Log ${w.wastage_id} has no supplier — cannot create a claim.`);
  const id = await nextId(tx, 'refund_claims', 'claim_id', 'RC-A', 5);
  const entries = [audit(actor, 'claim_created', `Draft created from ${w.wastage_id}`)];
  if (status === 'Submitted') entries.push(audit(actor, 'submitted', batchId ? `Batch ${batchId}` : undefined));
  await tx.execute(sql`INSERT INTO app.refund_claims
      (claim_id, wastage_id, supplier_id, clinic_id, ndc, claim_amount_usd, credited_amount_usd, status, created_date,
       submitted_date, policy_id, created_by, batch_id, audit_trail)
      VALUES (${id}, ${w.wastage_id}, ${w.supplier_id}, ${w.clinic_id}, ${w.ndc}, ${w.claimable_amount_usd}, 0, ${status}, ${TODAY},
              ${status === 'Submitted' ? sql`${TODAY}` : sql`NULL`}, ${w.policy_id}, ${actor.email}, ${batchId},
              ${JSON.stringify(entries)}::jsonb)`);
  await tx.execute(sql`UPDATE app.wastage_logs SET claim_id = ${id}, claim_status = ${status},
      audit_trail = audit_trail || ${auditJson(audit(actor, status === 'Submitted' ? 'claim_submitted' : 'claim_drafted', `${id}${batchId ? ` · batch ${batchId}` : ''}`))}::jsonb
      WHERE wastage_id = ${w.wastage_id}`);
  return id;
}

export async function decideWastage(
  db: AppDb,
  id: string,
  action: 'approve' | 'reject' | 'approve_draft',
  reason: string | null,
  actor: Actor,
) {
  assertCanWrite(actor);
  if (actor.role === 'pharmacist') throw new ActionError('Approvals are done by the pharmacy operations manager.', 403);
  return db.transaction(async (tx) => {
    const w = (
      await rows<{ wastage_id: string; log_status: string; is_claimable: boolean; claim_id: string | null; supplier_id: string | null; clinic_id: string; ndc: string; claimable_amount_usd: number; policy_id: string | null }>(
        tx,
        sql`SELECT wastage_id, log_status, is_claimable, claim_id, supplier_id, clinic_id, ndc, claimable_amount_usd, policy_id
            FROM app.wastage_logs WHERE wastage_id = ${id} FOR UPDATE`,
      )
    )[0];
    if (!w) throw new ActionError(`Log ${id} not found`, 404);
    if (action === 'reject') {
      if (!reason) throw new ActionError('A rejection reason is required.');
      await tx.execute(sql`UPDATE app.wastage_logs SET log_status = 'rejected', approved_by = ${actor.email}, approved_date = ${TODAY},
          audit_trail = audit_trail || ${auditJson(audit(actor, 'rejected', reason))}::jsonb WHERE wastage_id = ${id}`);
      return { wastage_id: id, log_status: 'rejected', claim_id: null };
    }
    await tx.execute(sql`UPDATE app.wastage_logs SET log_status = 'approved', approved_by = ${actor.email}, approved_date = ${TODAY},
        audit_trail = audit_trail || ${auditJson(audit(actor, 'approved', reason ?? undefined))}::jsonb WHERE wastage_id = ${id}`);
    let claimId: string | null = w.claim_id;
    if (action === 'approve_draft') {
      if (!w.is_claimable) throw new ActionError('This log is not claimable under the supplier policy — approved without a claim.');
      if (!w.claim_id) claimId = await insertDraftClaim(tx, w, actor, 'Draft', null);
    }
    return { wastage_id: id, log_status: 'approved', claim_id: claimId };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Refund claims
// ═══════════════════════════════════════════════════════════════════════════

export type ClaimRow = {
  claim_id: string; wastage_id: string | null; supplier_id: string; supplier_name: string; clinic_id: string; clinic_name: string;
  ndc: string; drug_name: string; lot_number: string | null; claim_amount_usd: number; credited_amount_usd: number; status: string;
  created_date: string | null; submitted_date: string | null; approved_date: string | null; credited_date: string | null;
  denied_date: string | null; days_open: number | null; denial_reason: string | null; policy_id: string | null; batch_id: string | null;
};

const CLAIM_COLS = sql`c.claim_id, c.wastage_id, c.supplier_id, s.supplier_name, c.clinic_id, cl.clinic_name, c.ndc, d.drug_name,
  w.lot_number, c.claim_amount_usd, c.credited_amount_usd, c.status, c.created_date::text AS created_date,
  c.submitted_date::text AS submitted_date, c.approved_date::text AS approved_date, c.credited_date::text AS credited_date,
  c.denied_date::text AS denied_date,
  CASE WHEN c.status IN ('Submitted','Approved') THEN (${TODAY} - c.submitted_date)::int
       WHEN c.status = 'Draft' THEN (${TODAY} - c.created_date)::int END AS days_open,
  c.denial_reason, c.policy_id, c.batch_id`;
const CLAIM_FROM = sql`app.refund_claims c
  JOIN app.suppliers s ON s.supplier_id = c.supplier_id
  JOIN app.clinics cl ON cl.clinic_id = c.clinic_id
  JOIN app.drugs d ON d.ndc = c.ndc
  LEFT JOIN app.wastage_logs w ON w.wastage_id = c.wastage_id`;

export async function listClaims(db: AppDb, opts: { supplier?: string; clinic?: string; status?: string; limit?: number }) {
  const f: SQL[] = [];
  if (opts.supplier) f.push(sql`c.supplier_id = ${opts.supplier}`);
  if (opts.clinic) f.push(sql`c.clinic_id = ${opts.clinic}`);
  if (opts.status) f.push(sql`c.status = ${opts.status}`);
  const where = f.length ? sql`WHERE ${sql.join(f, sql` AND `)}` : sql``;
  return rows<ClaimRow>(
    db,
    sql`SELECT ${CLAIM_COLS} FROM ${CLAIM_FROM} ${where}
        ORDER BY CASE c.status WHEN 'Draft' THEN 1 WHEN 'Submitted' THEN 2 WHEN 'Approved' THEN 3 WHEN 'Denied' THEN 4 ELSE 5 END,
                 COALESCE(c.submitted_date, c.created_date) DESC, c.claim_id DESC
        LIMIT ${Math.min(opts.limit ?? 400, 1500)}`,
  );
}

export async function claimsSummary(db: AppDb, opts: { supplier?: string; clinic?: string }) {
  const f: SQL[] = [sql`true`];
  if (opts.supplier) f.push(sql`c.supplier_id = ${opts.supplier}`);
  if (opts.clinic) f.push(sql`c.clinic_id = ${opts.clinic}`);
  const where = sql.join(f, sql` AND `);
  const wf: SQL[] = [sql`w.wastage_date < '2026-12-01'::date`];
  if (opts.clinic) wf.push(sql`w.clinic_id = ${opts.clinic}`);
  const [byStatus, kpi, recovery] = await Promise.all([
    rows<{ status: string; n: number; usd: number }>(
      db,
      sql`SELECT c.status, COUNT(*)::int AS n, COALESCE(SUM(c.claim_amount_usd), 0)::float8 AS usd FROM app.refund_claims c WHERE ${where} GROUP BY c.status`,
    ),
    rows<{ claimed_usd: number; credited_usd: number; outstanding_usd: number; denied_usd: number; avg_days_to_credit: number | null; vantage_avg_days_to_credit: number | null; others_avg_days_to_credit: number | null }>(
      db,
      sql`SELECT COALESCE(SUM(c.claim_amount_usd), 0)::float8 AS claimed_usd,
                 COALESCE(SUM(c.credited_amount_usd) FILTER (WHERE c.status = 'Credited'), 0)::float8 AS credited_usd,
                 COALESCE(SUM(c.claim_amount_usd) FILTER (WHERE c.status IN ('Submitted','Approved')), 0)::float8 AS outstanding_usd,
                 COALESCE(SUM(c.claim_amount_usd) FILTER (WHERE c.status = 'Denied'), 0)::float8 AS denied_usd,
                 AVG(c.credited_date - c.submitted_date) FILTER (WHERE c.status = 'Credited')::float8 AS avg_days_to_credit,
                 AVG(c.credited_date - c.submitted_date) FILTER (WHERE c.status = 'Credited' AND c.supplier_id = 'SUP-03')::float8 AS vantage_avg_days_to_credit,
                 AVG(c.credited_date - c.submitted_date) FILTER (WHERE c.status = 'Credited' AND c.supplier_id <> 'SUP-03')::float8 AS others_avg_days_to_credit
          FROM app.refund_claims c WHERE ${where}`,
    ),
    // Recovery = credited ÷ (credited + denied + claimable-but-never-claimed), by wastage date, December excluded.
    rows<{ supplier_id: string; supplier_name: string; period: 'before' | 'since'; credited: number; denied: number; missed: number }>(
      db,
      sql`SELECT s.supplier_id, s.supplier_name,
                 CASE WHEN w.wastage_date < '2026-09-01'::date THEN 'before' ELSE 'since' END AS period,
                 COALESCE(SUM(c.credited_amount_usd) FILTER (WHERE c.status = 'Credited'), 0)::float8 AS credited,
                 COALESCE(SUM(c.claim_amount_usd) FILTER (WHERE c.status = 'Denied'), 0)::float8 AS denied,
                 COALESCE(SUM(w.claimable_amount_usd) FILTER (WHERE w.claim_id IS NULL AND w.is_claimable), 0)::float8 AS missed
          FROM app.wastage_logs w
          JOIN app.suppliers s ON s.supplier_id = w.supplier_id
          LEFT JOIN app.refund_claims c ON c.claim_id = w.claim_id
          WHERE ${sql.join(wf, sql` AND `)}
          GROUP BY 1, 2, 3 ORDER BY 1, 3`,
    ),
  ]);
  const suppliersMap = new Map<string, { supplier_id: string; supplier_name: string; before: number | null; since: number | null; since_denied: number; since_missed: number }>();
  for (const r of recovery) {
    const cur = suppliersMap.get(r.supplier_id) ?? { supplier_id: r.supplier_id, supplier_name: r.supplier_name, before: null, since: null, since_denied: 0, since_missed: 0 };
    const denom = r.credited + r.denied + r.missed;
    const rate = denom > 0 ? r.credited / denom : null;
    if (r.period === 'before') cur.before = rate;
    else {
      cur.since = rate;
      cur.since_denied = r.denied;
      cur.since_missed = r.missed;
    }
    suppliersMap.set(r.supplier_id, cur);
  }
  const statuses = ['Draft', 'Submitted', 'Approved', 'Credited', 'Denied'].map((st) => {
    const r = byStatus.find((b) => b.status === st);
    return { status: st, n: r?.n ?? 0, usd: r?.usd ?? 0 };
  });
  return { statuses, kpis: kpi[0], recovery: [...suppliersMap.values()] };
}

export async function getClaim(db: AppDb, id: string) {
  const c = (
    await rows<ClaimRow & { audit_trail: AuditEntry[]; supplier_emails: EmailEntry[]; claims_contact: string | null; created_by: string | null }>(
      db,
      sql`SELECT ${CLAIM_COLS}, c.audit_trail, c.supplier_emails, s.claims_contact, c.created_by FROM ${CLAIM_FROM} WHERE c.claim_id = ${id}`,
    )
  )[0];
  if (!c) return null;
  const log = c.wastage_id ? await getWastage(db, c.wastage_id) : null;
  return { ...c, wastage_log: log };
}

export async function claimAction(
  db: AppDb,
  id: string,
  action: 'submit' | 'approve' | 'deny' | 'credit',
  opts: { reason?: string | null; credited_amount_usd?: number | null; credited_date?: string | null },
  actor: Actor,
) {
  assertCanWrite(actor);
  if (actor.role === 'pharmacist') throw new ActionError('Claims are managed by the pharmacy operations manager.', 403);
  return db.transaction(async (tx) => {
    const c = (
      await rows<{ claim_id: string; status: string; claim_amount_usd: number; wastage_id: string | null }>(
        tx,
        sql`SELECT claim_id, status, claim_amount_usd, wastage_id FROM app.refund_claims WHERE claim_id = ${id} FOR UPDATE`,
      )
    )[0];
    if (!c) throw new ActionError(`Claim ${id} not found`, 404);
    const from: Record<typeof action, string> = { submit: 'Draft', approve: 'Submitted', deny: 'Submitted', credit: 'Approved' };
    if (c.status !== from[action] && !(action === 'deny' && c.status === 'Approved')) {
      throw new ActionError(`Cannot ${action} a claim that is ${c.status}.`);
    }
    let set: SQL;
    let next: string;
    let note: string | undefined;
    if (action === 'submit') {
      next = 'Submitted';
      set = sql`status = 'Submitted', submitted_date = ${TODAY}`;
    } else if (action === 'approve') {
      next = 'Approved';
      set = sql`status = 'Approved', approved_date = ${TODAY}`;
    } else if (action === 'deny') {
      if (!opts.reason) throw new ActionError('A denial reason is required.');
      next = 'Denied';
      note = opts.reason;
      set = sql`status = 'Denied', denied_date = ${TODAY}, denial_reason = ${opts.reason}`;
    } else {
      const amt = opts.credited_amount_usd ?? Number(c.claim_amount_usd);
      if (!(amt >= 0)) throw new ActionError('Credited amount must be ≥ 0.');
      const when = opts.credited_date || DEMO_TODAY;
      next = 'Credited';
      note = `Credit $${amt.toFixed(2)} on ${when}`;
      set = sql`status = 'Credited', credited_date = ${when}::date, credited_amount_usd = ${amt}`;
    }
    const entry = audit(actor, next.toLowerCase(), note);
    await tx.execute(sql`UPDATE app.refund_claims SET ${set}, audit_trail = audit_trail || ${auditJson(entry)}::jsonb WHERE claim_id = ${id}`);
    if (c.wastage_id) {
      await tx.execute(sql`UPDATE app.wastage_logs SET claim_status = ${next},
          audit_trail = audit_trail || ${auditJson(audit(actor, `claim_${next.toLowerCase()}`, id))}::jsonb WHERE wastage_id = ${c.wastage_id}`);
    }
    return { claim_id: id, status: next };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Agent: at-risk credits → draft → create + submit
// ═══════════════════════════════════════════════════════════════════════════

export type AtRiskLog = {
  wastage_id: string; clinic_name: string; drug_name: string; supplier_id: string; supplier_name: string; lot_number: string | null;
  expiration_date: string | null; reason: string; log_status: string; filing_deadline: string; days_left: number;
  claimable_amount_usd: number; policy_id: string | null; filing_window_days: number | null;
};

export async function findAtRiskLogs(db: Exec, daysAhead = 7) {
  const r = await rows<AtRiskLog>(
    db,
    sql`SELECT w.wastage_id, c.clinic_name, d.drug_name, w.supplier_id, s.supplier_name, w.lot_number,
               w.expiration_date::text AS expiration_date, w.reason, w.log_status, w.filing_deadline::text AS filing_deadline,
               (w.filing_deadline - ${TODAY})::int AS days_left, w.claimable_amount_usd, w.policy_id, w.filing_window_days
        FROM ${WASTAGE_FROM}
        WHERE ${AT_RISK(daysAhead)}
        ORDER BY w.filing_deadline, w.claimable_amount_usd DESC`,
  );
  const total = r.reduce((s, x) => s + Number(x.claimable_amount_usd), 0);
  return { count: r.length, total_claimable_usd: Math.round(total * 100) / 100, logs: r };
}

export async function draftRefundClaims(db: AppDb, daysAhead = 7) {
  const { logs, total_claimable_usd } = await findAtRiskLogs(db, daysAhead);
  const groups = new Map<string, { supplier_id: string; supplier_name: string; policy_ids: Set<string>; logs: AtRiskLog[]; total: number }>();
  for (const l of logs) {
    const g = groups.get(l.supplier_id) ?? { supplier_id: l.supplier_id, supplier_name: l.supplier_name, policy_ids: new Set(), logs: [], total: 0 };
    g.logs.push(l);
    g.total += Number(l.claimable_amount_usd);
    if (l.policy_id) g.policy_ids.add(l.policy_id);
    groups.set(l.supplier_id, g);
  }
  const contacts = await rows<{ supplier_id: string; claims_contact: string | null }>(db, sql`SELECT supplier_id, claims_contact FROM app.suppliers`);
  return {
    claim_count: logs.length,
    total_claim_usd: total_claimable_usd,
    by_supplier: [...groups.values()].map((g) => ({
      supplier_id: g.supplier_id,
      supplier_name: g.supplier_name,
      claims_contact: contacts.find((c) => c.supplier_id === g.supplier_id)?.claims_contact ?? null,
      policy_ids: [...g.policy_ids],
      claim_count: g.logs.length,
      total_claim_usd: Math.round(g.total * 100) / 100,
      claims: g.logs.map((l) => ({
        wastage_id: l.wastage_id,
        clinic: l.clinic_name,
        drug: l.drug_name,
        lot_number: l.lot_number,
        claim_amount_usd: l.claimable_amount_usd,
        filing_deadline: l.filing_deadline,
        days_left: l.days_left,
        log_status: l.log_status,
        required_docs_ok: Boolean(l.lot_number),
        docs_note: l.lot_number ? 'lot number, NDC, expiration, quantity on file' : 'MISSING lot number — supplier will deny without it',
      })),
    })),
  };
}

/** WRITE: re-derives the at-risk set inside one transaction (row-locked), creates one Submitted claim per log. */
export async function createAndSubmitClaims(db: AppDb, daysAhead: number, actor: Actor) {
  assertCanWrite(actor);
  return db.transaction(async (tx) => {
    const locked = await rows<{ wastage_id: string; supplier_id: string | null; clinic_id: string; ndc: string; claimable_amount_usd: number; policy_id: string | null; lot_number: string | null }>(
      tx,
      sql`SELECT w.wastage_id, w.supplier_id, w.clinic_id, w.ndc, w.claimable_amount_usd, w.policy_id, w.lot_number
          FROM app.wastage_logs w WHERE ${AT_RISK(daysAhead)}
          ORDER BY w.supplier_id, w.filing_deadline FOR UPDATE OF w`,
    );
    const batches = new Map<string, string>();
    const created: Array<{ claim_id: string; wastage_id: string; supplier_id: string; claim_amount_usd: number; batch_id: string }> = [];
    const skipped: Array<{ wastage_id: string; reason: string }> = [];
    let batchSeq = (
      await rows<{ n: number }>(tx, sql`SELECT COUNT(DISTINCT batch_id)::int AS n FROM app.refund_claims WHERE batch_id IS NOT NULL`)
    )[0]?.n ?? 0;
    for (const w of locked) {
      if (!w.supplier_id) {
        skipped.push({ wastage_id: w.wastage_id, reason: 'no supplier' });
        continue;
      }
      let batch = batches.get(w.supplier_id);
      if (!batch) {
        batchSeq += 1;
        batch = `CB-1376-${String(batchSeq).padStart(4, '0')}`;
        batches.set(w.supplier_id, batch);
      }
      const id = await insertDraftClaim(tx, w, actor, 'Submitted', batch);
      created.push({ claim_id: id, wastage_id: w.wastage_id, supplier_id: w.supplier_id, claim_amount_usd: Number(w.claimable_amount_usd), batch_id: batch });
    }
    const total = created.reduce((s, c) => s + c.claim_amount_usd, 0);
    return {
      created_count: created.length,
      total_submitted_usd: Math.round(total * 100) / 100,
      batches: [...batches.entries()].map(([supplier_id, batch_id]) => ({
        supplier_id,
        batch_id,
        claim_ids: created.filter((c) => c.batch_id === batch_id).map((c) => c.claim_id),
        total_usd: Math.round(created.filter((c) => c.batch_id === batch_id).reduce((s, c) => s + c.claim_amount_usd, 0) * 100) / 100,
      })),
      skipped,
    };
  });
}

/** Mock supplier email: records an outgoing email on every claim in the batch. */
export async function sendSupplierEmail(db: AppDb, batchId: string, actor: Actor) {
  assertCanWrite(actor);
  const claims = await rows<{ claim_id: string; supplier_name: string; claims_contact: string | null; claim_amount_usd: number; drug_name: string; lot_number: string | null }>(
    db,
    sql`SELECT c.claim_id, s.supplier_name, s.claims_contact, c.claim_amount_usd, d.drug_name, w.lot_number
        FROM app.refund_claims c JOIN app.suppliers s USING (supplier_id) JOIN app.drugs d ON d.ndc = c.ndc
        LEFT JOIN app.wastage_logs w ON w.wastage_id = c.wastage_id
        WHERE c.batch_id = ${batchId} ORDER BY c.claim_id`,
  );
  if (!claims.length) throw new ActionError(`No claims found for batch ${batchId}`, 404);
  const to = claims[0].claims_contact ?? 'credits@supplier.example';
  const total = claims.reduce((s, c) => s + Number(c.claim_amount_usd), 0);
  const email: EmailEntry = {
    at: demoNowIso(),
    direction: 'outgoing',
    from: 'pharmacy-ops@horizononcology.example',
    to,
    subject: `Horizon Community Oncology Network — credit claim batch ${batchId} (${claims.length} claims, $${total.toFixed(2)})`,
    body:
      `Please find attached credit claim batch ${batchId} for expired / recalled product:\n` +
      claims.map((c) => `• ${c.claim_id} — ${c.drug_name}, lot ${c.lot_number ?? 'n/a'} — $${Number(c.claim_amount_usd).toFixed(2)}`).join('\n') +
      `\nLot number, NDC, expiration date, quantity and proof of purchase are included for each line.\n— Horizon Pharmacy Operations`,
  };
  await db.execute(sql`UPDATE app.refund_claims SET supplier_emails = supplier_emails || ${JSON.stringify([email])}::jsonb,
      audit_trail = audit_trail || ${auditJson(audit(actor, 'email_sent', `Batch ${batchId} → ${to}`))}::jsonb
      WHERE batch_id = ${batchId}`);
  return { batch_id: batchId, to, claim_count: claims.length, total_usd: Math.round(total * 100) / 100, confirmation: `Claim batch ${batchId} sent to ${to} (${claims.length} claims, $${total.toFixed(2)}).` };
}

// ═══════════════════════════════════════════════════════════════════════════
// Activity feed (Home)
// ═══════════════════════════════════════════════════════════════════════════

export type ActivityEvent = { at: string; by: string; role: string | null; action: string; notes: string | null; tool: string | null; entity: string; entity_id: string };

export async function recentActivity(db: AppDb, limit: number): Promise<ActivityEvent[]> {
  return rows<ActivityEvent>(
    db,
    sql`SELECT * FROM (
          SELECT e->>'at' AS at, e->>'by' AS by, e->>'role' AS role, e->>'action' AS action, e->>'notes' AS notes, e->>'tool' AS tool,
                 'wastage_log' AS entity, w.wastage_id AS entity_id
          FROM app.wastage_logs w, jsonb_array_elements(w.audit_trail) e
          UNION ALL
          SELECT e->>'at', e->>'by', e->>'role', e->>'action', e->>'notes', e->>'tool', 'refund_claim', c.claim_id
          FROM app.refund_claims c, jsonb_array_elements(c.audit_trail) e
          UNION ALL
          SELECT e->>'at', e->>'by', e->>'role', e->>'action', e->>'notes', e->>'tool', 'transfer', t.transfer_id
          FROM app.transfer_requests t, jsonb_array_elements(t.audit_trail) e
          UNION ALL
          SELECT e->>'at', e->>'by', e->>'role', e->>'action', e->>'notes', e->>'tool', 'drug', d.ndc
          FROM app.drugs d, jsonb_array_elements(d.audit_trail) e
          UNION ALL
          SELECT e->>'at', e->>'by', e->>'role', e->>'action', e->>'notes', e->>'tool', 'policy', p.policy_id
          FROM app.refund_policies p, jsonb_array_elements(p.audit_trail) e
        ) x
        WHERE COALESCE(tool, '') <> 'delta_sync'
        ORDER BY at DESC
        LIMIT ${limit}`,
  );
}
