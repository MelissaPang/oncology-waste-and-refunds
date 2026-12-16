import { sql } from 'drizzle-orm';
import { getExecutionContext } from '@databricks/appkit';
import type { AppDb } from './index.js';
import {
  clinics,
  drugDemand,
  drugs,
  inventoryLots,
  refundClaims,
  refundPolicies,
  suppliers,
  transferCandidates,
  transferRequests,
  wastageLogs,
} from './schema.js';

/**
 * One-shot Delta → Lakebase seed for the Horizon pharmacy console.
 *
 * Delta (`<catalog>.<schema>` — raw_* reference tables + gold_* tables built
 * by data_generation/build_tables.sql) is the analytical source of truth; this
 * copies the operational subset into Lakebase so the forms, approvals, claim
 * workflow and the agent can write transactionally. Talk track: in production
 * this is a Lakebase Synced Table.
 *
 * Idempotent in the "only-if-destination-empty" sense — skips when
 * `app.wastage_logs` already has rows. The "Reset demo" button truncates the
 * mirror first (`wipeMirroredTables`) and then calls this with
 * `{ forceIfAnyEmpty: true }`.
 *
 * Type care: the SQL Statements API returns every cell as a string (or null),
 * so each column is coerced explicitly (DATE → 'YYYY-MM-DD' text, DOUBLE →
 * number, BOOLEAN → boolean).
 */

export type DataConfig = {
  catalog: string;
  schema: string;
  tables: {
    clinics: string;
    suppliers: string;
    drugs: string;
    refundPolicies: string;
    dispenseUsage: string;
    inventory: string;
    transferCandidates: string;
    wastage: string;
    claims: string;
    transfers: string;
  };
};

type Row = Record<string, string | null>;

const num = (v: string | null | undefined): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);
const num0 = (v: string | null | undefined): number => num(v) ?? 0;
const int = (v: string | null | undefined): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const bool = (v: string | null | undefined): boolean => v === 'true' || v === '1';
const dt = (v: string | null | undefined): string | null =>
  v === null || v === undefined || v === '' ? null : v.slice(0, 10);
const str = (v: string | null | undefined): string | null =>
  v === null || v === undefined || v === '' ? null : v;

/** Seed audit entry so every synced row's timeline starts somewhere. */
function seedAudit(at: string | null, by: string | null, action: string, notes?: string) {
  return [
    {
      at: `${at ?? '2026-01-01'}T09:00:00.000Z`,
      by: by ?? 'system',
      action,
      notes,
      tool: 'delta_sync',
    },
  ];
}

export async function syncFromDelta(
  db: AppDb,
  cfg: DataConfig,
  opts: { forceIfAnyEmpty?: boolean } = {},
): Promise<void> {
  const exists = await db.execute(sql`SELECT COUNT(*)::int AS n FROM app.wastage_logs`);
  const n = (exists.rows[0] as { n: number } | undefined)?.n ?? 0;
  if (n > 0 && !opts.forceIfAnyEmpty) return;

  const warehouseId = process.env.DATABRICKS_WAREHOUSE_ID;
  if (!warehouseId) {
    console.warn('[sync] DATABRICKS_WAREHOUSE_ID not set — skipping Delta sync');
    return;
  }
  if (!cfg.catalog || !cfg.schema) {
    console.warn('[sync] DEMO_CATALOG / DEMO_SCHEMA not set — skipping Delta sync');
    return;
  }

  console.log('[sync] Starting Delta → Lakebase sync (parallel)…');
  const t0 = Date.now();
  const fq = (name: keyof DataConfig['tables']) =>
    `${cfg.catalog}.${cfg.schema}.${cfg.tables[name]}`;
  const q = (stmt: string) => execSql<Row>(warehouseId, stmt);

  const [
    clinicRows,
    supplierRows,
    drugRows,
    policyRows,
    demandRows,
    lotRows,
    candidateRows,
    wastageRows,
    claimRows,
    transferRows,
  ] = await Promise.all([
    q(`SELECT clinic_id, clinic_name, city, state, region, lat, lng FROM ${fq('clinics')}`),
    q(`SELECT supplier_id, supplier_name, supplier_type, claims_contact FROM ${fq('suppliers')}`),
    q(`SELECT ndc, drug_name, generic_name, drug_form, package_description, unit_cost_usd,
              primary_supplier_id, therapeutic_class FROM ${fq('drugs')}`),
    q(`SELECT policy_id, supplier_id, revision, CAST(effective_date AS STRING) AS effective_date,
              CAST(end_date AS STRING) AS end_date, filing_window_days, credit_pct_unopened_expired,
              partial_vial_creditable, partial_vial_credit_pct, damaged_creditable,
              recall_credit_pct, policy_document, is_current FROM ${fq('refundPolicies')}`),
    q(`SELECT clinic_id, ndc, ROUND(AVG(units_dispensed), 2) AS avg_weekly_usage
       FROM ${fq('dispenseUsage')}
       WHERE week_start >= DATE'2026-12-16' - INTERVAL 84 DAYS
       GROUP BY clinic_id, ndc`),
    q(`SELECT lot_record_id, clinic_id, ndc, lot_number, CAST(expiration_date AS STRING) AS expiration_date,
              quantity_on_hand, unit_cost_usd, supplier_id, avg_weekly_usage, surplus_units
       FROM ${fq('inventory')}`),
    q(`SELECT priority_rank, lot_record_id, ndc, drug_name, lot_number,
              CAST(expiration_date AS STRING) AS expiration_date, from_clinic_id, to_clinic_id,
              to_clinic_avg_weekly_usage, surplus_units, transfer_units, unit_cost_usd, transfer_value_usd
       FROM ${fq('transferCandidates')}`),
    q(`SELECT wastage_id, clinic_id, ndc, supplier_id, lot_number,
              CAST(expiration_date AS STRING) AS expiration_date, quantity, unit_cost_usd,
              wastage_cost_usd, reason, CAST(wastage_date AS STRING) AS wastage_date,
              CAST(discovered_date AS STRING) AS discovered_date, CAST(logged_date AS STRING) AS logged_date,
              logged_by, logged_by_role, notes, photo_attached, log_status, approved_by,
              CAST(approved_date AS STRING) AS approved_date, source_system, policy_id,
              filing_window_days, CAST(filing_deadline AS STRING) AS filing_deadline, is_claimable,
              claimable_amount_usd, claim_id, claim_status
       FROM ${fq('wastage')}`),
    q(`SELECT claim_id, wastage_id, supplier_id, clinic_id, ndc, claim_amount_usd, credited_amount_usd,
              status, CAST(created_date AS STRING) AS created_date, CAST(submitted_date AS STRING) AS submitted_date,
              CAST(approved_date AS STRING) AS approved_date, CAST(credited_date AS STRING) AS credited_date,
              CAST(denied_date AS STRING) AS denied_date, denial_reason, policy_id, created_by
       FROM ${fq('claims')}`),
    q(`SELECT t.transfer_id, t.from_clinic_id, t.to_clinic_id, t.ndc, t.lot_number, t.quantity, t.value_usd,
              t.requested_by, CAST(t.requested_date AS STRING) AS requested_date, t.status,
              CAST(t.received_date AS STRING) AS received_date, d.drug_form
       FROM ${fq('transfers')} t LEFT JOIN ${fq('drugs')} d USING (ndc)`),
  ]);
  console.log(`[sync]   queries done (${((Date.now() - t0) / 1000).toFixed(1)}s) — inserting…`);

  await db.transaction(async (tx) => {
    if (clinicRows.length)
      await tx.insert(clinics).values(clinicRows.map((r) => ({
        clinicId: r.clinic_id!, clinicName: r.clinic_name ?? r.clinic_id!, city: str(r.city),
        state: str(r.state), region: str(r.region), lat: num(r.lat), lng: num(r.lng),
      }))).onConflictDoNothing();
    if (supplierRows.length)
      await tx.insert(suppliers).values(supplierRows.map((r) => ({
        supplierId: r.supplier_id!, supplierName: r.supplier_name ?? r.supplier_id!,
        supplierType: str(r.supplier_type), claimsContact: str(r.claims_contact),
      }))).onConflictDoNothing();
    if (drugRows.length)
      await tx.insert(drugs).values(drugRows.map((r) => ({
        ndc: r.ndc!, drugName: r.drug_name ?? r.ndc!, genericName: str(r.generic_name),
        drugForm: str(r.drug_form), packageDescription: str(r.package_description),
        unitCostUsd: num0(r.unit_cost_usd), primarySupplierId: str(r.primary_supplier_id),
        therapeuticClass: str(r.therapeutic_class),
      }))).onConflictDoNothing();
    if (policyRows.length)
      await tx.insert(refundPolicies).values(policyRows.map((r) => ({
        policyId: r.policy_id!, supplierId: r.supplier_id!, revision: int(r.revision),
        effectiveDate: dt(r.effective_date), endDate: dt(r.end_date),
        filingWindowDays: int(r.filing_window_days) ?? 0,
        creditPctUnopenedExpired: int(r.credit_pct_unopened_expired),
        partialVialCreditable: bool(r.partial_vial_creditable),
        partialVialCreditPct: int(r.partial_vial_credit_pct),
        damagedCreditable: bool(r.damaged_creditable), recallCreditPct: int(r.recall_credit_pct),
        policyDocument: str(r.policy_document), isCurrent: bool(r.is_current),
      }))).onConflictDoNothing();
    await chunkInsert(demandRows, 2_000, (chunk) =>
      tx.insert(drugDemand).values(chunk.map((r) => ({
        clinicId: r.clinic_id!, ndc: r.ndc!, avgWeeklyUsage: num0(r.avg_weekly_usage),
      }))).onConflictDoNothing());
    await chunkInsert(lotRows, 2_000, (chunk) =>
      tx.insert(inventoryLots).values(chunk.map((r) => ({
        lotRecordId: r.lot_record_id!, clinicId: r.clinic_id!, ndc: r.ndc!, lotNumber: str(r.lot_number),
        expirationDate: dt(r.expiration_date)!, quantityOnHand: int(r.quantity_on_hand) ?? 0,
        unitCostUsd: num0(r.unit_cost_usd), supplierId: str(r.supplier_id),
        avgWeeklyUsage: num(r.avg_weekly_usage), surplusUnits: Math.max(0, int(r.surplus_units) ?? 0),
      }))).onConflictDoNothing());
    if (candidateRows.length)
      await tx.insert(transferCandidates).values(candidateRows.map((r) => ({
        priorityRank: int(r.priority_rank)!, lotRecordId: r.lot_record_id!, ndc: r.ndc!,
        drugName: str(r.drug_name), lotNumber: str(r.lot_number), expirationDate: dt(r.expiration_date),
        fromClinicId: r.from_clinic_id!, toClinicId: r.to_clinic_id!,
        toClinicAvgWeeklyUsage: num(r.to_clinic_avg_weekly_usage), surplusUnits: int(r.surplus_units),
        transferUnits: int(r.transfer_units) ?? 0, unitCostUsd: num(r.unit_cost_usd),
        transferValueUsd: num0(r.transfer_value_usd),
      }))).onConflictDoNothing();
    // ~32 cols per wastage row → 1,500-row chunks stay well under 65,535 params.
    await chunkInsert(wastageRows, 1_500, (chunk) =>
      tx.insert(wastageLogs).values(chunk.map((r) => ({
        wastageId: r.wastage_id!, clinicId: r.clinic_id!, ndc: r.ndc!, supplierId: str(r.supplier_id),
        lotNumber: str(r.lot_number), expirationDate: dt(r.expiration_date), quantity: num0(r.quantity),
        unitCostUsd: num(r.unit_cost_usd), wastageCostUsd: num0(r.wastage_cost_usd), reason: r.reason ?? 'expired',
        wastageDate: dt(r.wastage_date), discoveredDate: dt(r.discovered_date), loggedDate: dt(r.logged_date),
        loggedBy: str(r.logged_by), loggedByRole: str(r.logged_by_role), notes: str(r.notes),
        photoAttached: bool(r.photo_attached), photoFilename: bool(r.photo_attached) ? `${r.wastage_id}.jpg` : null,
        logStatus: r.log_status ?? 'pending_review', approvedBy: str(r.approved_by),
        approvedDate: dt(r.approved_date), sourceSystem: str(r.source_system), policyId: str(r.policy_id),
        filingWindowDays: int(r.filing_window_days), filingDeadline: dt(r.filing_deadline),
        isClaimable: bool(r.is_claimable), claimableAmountUsd: num0(r.claimable_amount_usd),
        claimId: str(r.claim_id), claimStatus: r.claim_status ?? 'No claim',
        auditTrail: [
          ...seedAudit(dt(r.logged_date), str(r.logged_by), 'logged', `Imported from ${r.source_system ?? 'legacy list'}`),
          ...(r.approved_date ? seedAudit(dt(r.approved_date), str(r.approved_by), r.log_status === 'rejected' ? 'rejected' : 'approved') : []),
        ],
      }))).onConflictDoNothing());
    await chunkInsert(claimRows, 2_000, (chunk) =>
      tx.insert(refundClaims).values(chunk.map((r) => {
        const audit = [
          ...seedAudit(dt(r.created_date), str(r.created_by), 'claim_created', 'Draft created'),
          ...(r.submitted_date ? seedAudit(dt(r.submitted_date), str(r.created_by), 'submitted') : []),
          ...(r.approved_date ? seedAudit(dt(r.approved_date), 'supplier', 'supplier_approved') : []),
          ...(r.credited_date ? seedAudit(dt(r.credited_date), 'supplier', 'credited', `Credit $${num0(r.credited_amount_usd).toFixed(2)}`) : []),
          ...(r.denied_date ? seedAudit(dt(r.denied_date), 'supplier', 'denied', str(r.denial_reason) ?? undefined) : []),
        ];
        return {
          claimId: r.claim_id!, wastageId: str(r.wastage_id), supplierId: r.supplier_id!, clinicId: r.clinic_id!,
          ndc: r.ndc!, claimAmountUsd: num0(r.claim_amount_usd), creditedAmountUsd: num0(r.credited_amount_usd),
          status: r.status ?? 'Draft', createdDate: dt(r.created_date), submittedDate: dt(r.submitted_date),
          approvedDate: dt(r.approved_date), creditedDate: dt(r.credited_date), deniedDate: dt(r.denied_date),
          denialReason: str(r.denial_reason), policyId: str(r.policy_id), createdBy: str(r.created_by),
          auditTrail: audit,
        };
      })).onConflictDoNothing());
    if (transferRows.length)
      await tx.insert(transferRequests).values(transferRows.map((r) => ({
        transferId: r.transfer_id!, fromClinicId: r.from_clinic_id!, toClinicId: r.to_clinic_id!, ndc: r.ndc!,
        lotNumber: str(r.lot_number), quantity: int(r.quantity) ?? 0, valueUsd: num0(r.value_usd),
        requestedBy: str(r.requested_by), requestedDate: dt(r.requested_date), status: r.status ?? 'requested',
        receivedDate: dt(r.received_date), coldChain: r.drug_form === 'infusion',
        auditTrail: seedAudit(dt(r.requested_date), str(r.requested_by), 'transfer_requested'),
      }))).onConflictDoNothing();
  });

  console.log(
    `[sync] Done in ${((Date.now() - t0) / 1000).toFixed(1)}s — clinics ${clinicRows.length}, suppliers ${supplierRows.length}, ` +
      `drugs ${drugRows.length}, policies ${policyRows.length}, demand ${demandRows.length}, lots ${lotRows.length}, ` +
      `candidates ${candidateRows.length}, wastage ${wastageRows.length}, claims ${claimRows.length}, transfers ${transferRows.length}`,
  );
}

export async function wipeMirroredTables(db: AppDb): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`TRUNCATE TABLE app.feedback, app.messages, app.conversations RESTART IDENTITY CASCADE`);
    await tx.execute(sql`TRUNCATE TABLE app.wastage_logs, app.refund_claims, app.transfer_requests,
      app.transfer_candidates, app.inventory_lots, app.drug_demand, app.refund_policies, app.drugs,
      app.suppliers, app.clinics RESTART IDENTITY CASCADE`);
  });
}

async function execSql<T>(
  warehouseId: string,
  statement: string,
): Promise<T[]> {
  const { client } = getExecutionContext();
  type StmtResp = {
    statement_id: string;
    status: { state: string; error?: { message: string } };
    manifest?: {
      schema: { columns: Array<{ name: string }> };
      chunks?: Array<{ chunk_index: number; row_count: number }>;
    };
    result?: {
      chunk_index: number;
      row_count: number;
      data_array?: Array<Array<unknown>>;
      next_chunk_index?: number;
    };
  };

  const initial = (await client.apiClient.request({
    method: 'POST',
    path: '/api/2.0/sql/statements',
    payload: {
      statement,
      warehouse_id: warehouseId,
      wait_timeout: '50s',
      on_wait_timeout: 'CONTINUE',
      disposition: 'INLINE',
      format: 'JSON_ARRAY',
    },
    headers: new Headers(),
    raw: false,
    query: {},
  })) as StmtResp;

  // Cap total polling at 10 minutes. The warehouse can take a couple of
  // minutes to spin from idle + scan, but a state stuck in RUNNING beyond
  // 10 min is broken — fail loud instead of silently blocking boot forever.
  const POLL_DEADLINE_MS = 10 * 60 * 1000;
  const startedAt = Date.now();

  let cur = initial;
  while (
    cur.status.state !== 'SUCCEEDED' &&
    cur.status.state !== 'FAILED' &&
    cur.status.state !== 'CANCELED'
  ) {
    if (Date.now() - startedAt > POLL_DEADLINE_MS) {
      throw new Error(
        `[sync] SQL still ${cur.status.state} after 10 minutes — aborting (statement_id=${cur.statement_id})`,
      );
    }
    await new Promise((r) => setTimeout(r, 1000));
    cur = (await client.apiClient.request({
      method: 'GET',
      path: `/api/2.0/sql/statements/${cur.statement_id}`,
      headers: new Headers(),
      raw: false,
      query: {},
    })) as StmtResp;
  }
  if (cur.status.state !== 'SUCCEEDED') {
    throw new Error(
      `[sync] SQL failed: ${cur.status.error?.message ?? cur.status.state}`,
    );
  }

  const cols = cur.manifest?.schema.columns.map((c) => c.name) ?? [];
  const rows: T[] = [];
  let chunk = cur.result;
  while (chunk) {
    for (const row of chunk.data_array ?? []) {
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < cols.length; i++) obj[cols[i]] = row[i];
      rows.push(obj as T);
    }
    if (chunk.next_chunk_index === undefined || chunk.next_chunk_index === null) break;
    chunk = (await client.apiClient.request({
      method: 'GET',
      path: `/api/2.0/sql/statements/${cur.statement_id}/result/chunks/${chunk.next_chunk_index}`,
      headers: new Headers(),
      raw: false,
      query: {},
    })) as StmtResp['result'];
  }
  return rows;
}

async function chunkInsert<T>(
  rows: T[],
  size: number,
  fn: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += size) {
    await fn(rows.slice(i, i + size));
  }
}
