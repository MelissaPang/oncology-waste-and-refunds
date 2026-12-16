import {
  text,
  timestamp,
  date,
  uuid,
  integer,
  doublePrecision,
  jsonb,
  pgSchema,
  index,
  uniqueIndex,
  boolean,
} from 'drizzle-orm/pg-core';

/**
 * Lakebase schema, under `app.*` — Horizon Pharmacy Waste & Refunds.
 *
 *   1. Chat state  (conversations, messages, feedback) — assistant history.
 *   2. Reference   (clinics, suppliers, drugs, refund_policies, drug_demand).
 *   3. Operations  (inventory_lots, transfer_candidates, wastage_logs,
 *                   refund_claims, transfer_requests) — the system of record
 *                   that replaces the SharePoint lists. Each operational row
 *                   carries an append-only `audit_trail` JSONB (who did what,
 *                   in which role, via the UI or an agent tool) that powers the
 *                   drawers' activity timelines and the Home activity feed.
 */
export const appSchema = pgSchema('app');

// ============================================================================
// Chat state
// ============================================================================

export const conversations = appSchema.table(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userEmail: text('user_email').notNull(),
    title: text('title').notNull(),
    // 'default' for regular chats, 'demo_dock' for the floating dock's
    // persistent conversation (one per user).
    kind: text('kind', { enum: ['default', 'demo_dock'] })
      .notNull()
      .default('default'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('conversations_user_idx').on(t.userEmail, t.updatedAt),
    index('conversations_kind_idx').on(t.userEmail, t.kind),
  ],
);

export const messages = appSchema.table(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['user', 'assistant', 'system'] }).notNull(),
    content: text('content').notNull(),
    position: integer('position').notNull(),
    traceId: text('trace_id'),
    // Captured reasoning steps (tool calls, outputs, intermediate messages)
    // for assistant messages. Shape matches client's ThinkingEvent union.
    thinking: jsonb('thinking').$type<ThinkingEntry[]>().notNull().default([]),
    // If the agent run failed, the error message is persisted here so a
    // page reload still shows what went wrong (instead of an empty bubble).
    error: text('error'),
    // True when the turn was stopped by the user (Stop button or page
    // navigation away from an in-flight stream). The assistant's partial
    // streamed content is still kept in `content` for context; the UI
    // renders a "Canceled by the user" banner below it.
    canceled: boolean('canceled').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // Unique on (conversation_id, position) so the `SELECT MAX + 1` race in
    // appendMessage surfaces as a constraint error (caller retries) instead
    // of silently inserting two messages at the same position — which
    // would break the on-reload ordering. Doubles as the lookup index.
    uniqueIndex('messages_convo_pos_uq').on(t.conversationId, t.position),
  ],
);

export const feedback = appSchema.table(
  'feedback',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userEmail: text('user_email').notNull(),
    value: text('value', { enum: ['up', 'down'] }).notNull(),
    rationale: text('rationale'),
    traceId: text('trace_id'),
    mlflowAssessmentId: text('mlflow_assessment_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('feedback_message_idx').on(t.messageId)],
);

// ============================================================================
// Horizon pharmacy domain — Delta mirror + operational write surface.
// Seeded from Delta at boot by db/sync.ts (reference data, inventory, the
// wastage log history, refund claims, transfers). The app's forms, approvals,
// claim status changes and the agent's writes all land here. Rows the app
// creates carry an "A" id prefix (WL-A#####, RC-A#####, TR-A####).
// ============================================================================

export const clinics = appSchema.table('clinics', {
  clinicId: text('clinic_id').primaryKey(),
  clinicName: text('clinic_name').notNull(),
  city: text('city'),
  state: text('state'),
  region: text('region'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
});

export const suppliers = appSchema.table('suppliers', {
  supplierId: text('supplier_id').primaryKey(),
  supplierName: text('supplier_name').notNull(),
  supplierType: text('supplier_type'),
  claimsContact: text('claims_contact'),
});

export const drugs = appSchema.table('drugs', {
  ndc: text('ndc').primaryKey(),
  drugName: text('drug_name').notNull(),
  genericName: text('generic_name'),
  drugForm: text('drug_form'),
  packageDescription: text('package_description'),
  unitCostUsd: doublePrecision('unit_cost_usd').notNull(),
  primarySupplierId: text('primary_supplier_id'),
  therapeuticClass: text('therapeutic_class'),
  auditTrail: jsonb('audit_trail').$type<AuditEntry[]>().notNull().default([]),
});

export const refundPolicies = appSchema.table(
  'refund_policies',
  {
    policyId: text('policy_id').primaryKey(),
    supplierId: text('supplier_id').notNull(),
    revision: integer('revision'),
    effectiveDate: date('effective_date'),
    endDate: date('end_date'),
    filingWindowDays: integer('filing_window_days').notNull(),
    creditPctUnopenedExpired: integer('credit_pct_unopened_expired'),
    partialVialCreditable: boolean('partial_vial_creditable'),
    partialVialCreditPct: integer('partial_vial_credit_pct'),
    damagedCreditable: boolean('damaged_creditable'),
    recallCreditPct: integer('recall_credit_pct'),
    policyDocument: text('policy_document'),
    isCurrent: boolean('is_current'),
    auditTrail: jsonb('audit_trail').$type<AuditEntry[]>().notNull().default([]),
  },
  (t) => [index('refund_policies_supplier_idx').on(t.supplierId)],
);

/** Holding-clinic + network demand per drug (avg weekly units, last 12 weeks). */
export const drugDemand = appSchema.table(
  'drug_demand',
  {
    clinicId: text('clinic_id').notNull(),
    ndc: text('ndc').notNull(),
    avgWeeklyUsage: doublePrecision('avg_weekly_usage').notNull(),
  },
  (t) => [uniqueIndex('drug_demand_pk').on(t.clinicId, t.ndc)],
);

export const inventoryLots = appSchema.table(
  'inventory_lots',
  {
    lotRecordId: text('lot_record_id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    ndc: text('ndc').notNull(),
    lotNumber: text('lot_number'),
    expirationDate: date('expiration_date').notNull(),
    quantityOnHand: integer('quantity_on_hand').notNull(),
    unitCostUsd: doublePrecision('unit_cost_usd').notNull(),
    supplierId: text('supplier_id'),
    avgWeeklyUsage: doublePrecision('avg_weekly_usage'),
    surplusUnits: integer('surplus_units').notNull().default(0),
  },
  (t) => [
    index('inventory_lots_clinic_idx').on(t.clinicId, t.expirationDate),
    index('inventory_lots_ndc_idx').on(t.ndc),
  ],
);

export const transferCandidates = appSchema.table('transfer_candidates', {
  priorityRank: integer('priority_rank').primaryKey(),
  lotRecordId: text('lot_record_id').notNull(),
  ndc: text('ndc').notNull(),
  drugName: text('drug_name'),
  lotNumber: text('lot_number'),
  expirationDate: date('expiration_date'),
  fromClinicId: text('from_clinic_id').notNull(),
  toClinicId: text('to_clinic_id').notNull(),
  toClinicAvgWeeklyUsage: doublePrecision('to_clinic_avg_weekly_usage'),
  surplusUnits: integer('surplus_units'),
  transferUnits: integer('transfer_units').notNull(),
  unitCostUsd: doublePrecision('unit_cost_usd'),
  transferValueUsd: doublePrecision('transfer_value_usd').notNull(),
  /** Set when a transfer request has been raised for this recommendation. */
  transferId: text('transfer_id'),
});

export const wastageLogs = appSchema.table(
  'wastage_logs',
  {
    wastageId: text('wastage_id').primaryKey(),
    clinicId: text('clinic_id').notNull(),
    ndc: text('ndc').notNull(),
    supplierId: text('supplier_id'),
    lotNumber: text('lot_number'),
    expirationDate: date('expiration_date'),
    quantity: doublePrecision('quantity').notNull(),
    unitCostUsd: doublePrecision('unit_cost_usd'),
    wastageCostUsd: doublePrecision('wastage_cost_usd').notNull(),
    reason: text('reason').notNull(),
    wastageDate: date('wastage_date'),
    discoveredDate: date('discovered_date'),
    loggedDate: date('logged_date'),
    loggedBy: text('logged_by'),
    loggedByRole: text('logged_by_role'),
    notes: text('notes'),
    photoFilename: text('photo_filename'),
    photoAttached: boolean('photo_attached').notNull().default(false),
    logStatus: text('log_status').notNull().default('pending_review'),
    approvedBy: text('approved_by'),
    approvedDate: date('approved_date'),
    sourceSystem: text('source_system'),
    policyId: text('policy_id'),
    filingWindowDays: integer('filing_window_days'),
    filingDeadline: date('filing_deadline'),
    isClaimable: boolean('is_claimable').notNull().default(false),
    claimableAmountUsd: doublePrecision('claimable_amount_usd').notNull().default(0),
    claimId: text('claim_id'),
    claimStatus: text('claim_status').notNull().default('No claim'),
    auditTrail: jsonb('audit_trail').$type<AuditEntry[]>().notNull().default([]),
  },
  (t) => [
    index('wastage_logs_status_idx').on(t.logStatus),
    index('wastage_logs_clinic_idx').on(t.clinicId, t.loggedDate),
    index('wastage_logs_deadline_idx').on(t.filingDeadline),
  ],
);

export const refundClaims = appSchema.table(
  'refund_claims',
  {
    claimId: text('claim_id').primaryKey(),
    wastageId: text('wastage_id'),
    supplierId: text('supplier_id').notNull(),
    clinicId: text('clinic_id').notNull(),
    ndc: text('ndc').notNull(),
    claimAmountUsd: doublePrecision('claim_amount_usd').notNull(),
    creditedAmountUsd: doublePrecision('credited_amount_usd').notNull().default(0),
    status: text('status').notNull(),
    createdDate: date('created_date'),
    submittedDate: date('submitted_date'),
    approvedDate: date('approved_date'),
    creditedDate: date('credited_date'),
    deniedDate: date('denied_date'),
    denialReason: text('denial_reason'),
    policyId: text('policy_id'),
    createdBy: text('created_by'),
    batchId: text('batch_id'),
    auditTrail: jsonb('audit_trail').$type<AuditEntry[]>().notNull().default([]),
    supplierEmails: jsonb('supplier_emails').$type<EmailEntry[]>().notNull().default([]),
  },
  (t) => [
    index('refund_claims_status_idx').on(t.status),
    index('refund_claims_supplier_idx').on(t.supplierId),
    index('refund_claims_wastage_idx').on(t.wastageId),
  ],
);

export const transferRequests = appSchema.table(
  'transfer_requests',
  {
    transferId: text('transfer_id').primaryKey(),
    fromClinicId: text('from_clinic_id').notNull(),
    toClinicId: text('to_clinic_id').notNull(),
    ndc: text('ndc').notNull(),
    lotNumber: text('lot_number'),
    lotRecordId: text('lot_record_id'),
    quantity: integer('quantity').notNull(),
    valueUsd: doublePrecision('value_usd').notNull(),
    requestedBy: text('requested_by'),
    requestedDate: date('requested_date'),
    status: text('status').notNull().default('requested'),
    receivedDate: date('received_date'),
    coldChain: boolean('cold_chain').notNull().default(false),
    auditTrail: jsonb('audit_trail').$type<AuditEntry[]>().notNull().default([]),
  },
  (t) => [index('transfer_requests_status_idx').on(t.status)],
);

// ============================================================================
// JSONB entry shapes
// ============================================================================

/** Outgoing supplier correspondence for a claim (append-only). */
export type EmailEntry = {
  at: string;
  direction: 'outgoing' | 'incoming';
  from?: string;
  to?: string;
  subject: string;
  body: string;
};

/** Append-only audit entry on wastage logs, claims, transfers, reference data. */
export type AuditEntry = {
  at: string;
  by: string;
  role?: string;
  action: string;
  notes?: string;
  tool?: string;
};

export type ThinkingEntry =
  | { kind: 'tool_call'; callId: string; name: string; args: string }
  | { kind: 'tool_output'; callId: string; output: string }
  | { kind: 'intermediate_message'; text: string };
