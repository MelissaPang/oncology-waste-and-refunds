/** API row shapes — mirror server/db/queries/pharmacy.ts. */

export type AuditEntry = { at: string; by: string; role?: string; action: string; notes?: string; tool?: string };
export type EmailEntry = { at: string; direction: 'outgoing' | 'incoming'; from?: string; to?: string; subject: string; body: string };

export type HomeSummary = {
  expiring30_usd: number; expiring30_lots: number; pending_review: number; incomplete: number;
  open_claims_usd: number; open_claims: number; credited_12mo_usd: number; at_risk_logs: number; at_risk_usd: number;
  demo_today: string;
};

export type Clinic = { clinic_id: string; clinic_name: string; city: string | null; state: string | null; region: string | null };
export type Supplier = { supplier_id: string; supplier_name: string; supplier_type: string | null; claims_contact: string | null };
export type Drug = {
  ndc: string; drug_name: string; generic_name: string | null; drug_form: string | null; package_description: string | null;
  unit_cost_usd: number; primary_supplier_id: string | null; supplier_name: string | null; therapeutic_class: string | null;
  audit_trail: AuditEntry[];
};
export type Policy = {
  policy_id: string; supplier_id: string; supplier_name: string | null; revision: number | null; effective_date: string | null;
  end_date: string | null; filing_window_days: number; credit_pct_unopened_expired: number | null;
  partial_vial_creditable: boolean | null; partial_vial_credit_pct: number | null; damaged_creditable: boolean | null;
  recall_credit_pct: number | null; policy_document: string | null; is_current: boolean | null; audit_trail: AuditEntry[];
};
export type ReferenceData = { clinics: Clinic[]; suppliers: Supplier[]; drugs: Drug[]; policies: Policy[] };

export type ExpiringLot = {
  lot_record_id: string; clinic_id: string; clinic_name: string; ndc: string; drug_name: string; generic_name: string | null;
  drug_form: string | null; supplier_name: string | null; lot_number: string | null; expiration_date: string; days_left: number;
  quantity_on_hand: number; unit_cost_usd: number; value_at_risk_usd: number; surplus_units: number;
  suggested_clinic_id: string | null; suggested_clinic_name: string | null; suggested_units: number | null; transfer_id: string | null;
};
export type TransferCandidate = {
  priority_rank: number; lot_record_id: string; ndc: string; drug_name: string | null; drug_form: string | null;
  lot_number: string | null; expiration_date: string | null; days_left: number | null; from_clinic_id: string; from_clinic_name: string;
  to_clinic_id: string; to_clinic_name: string; to_clinic_avg_weekly_usage: number | null; surplus_units: number | null;
  transfer_units: number; unit_cost_usd: number | null; transfer_value_usd: number; transfer_id: string | null; transfer_status: string | null;
};
export type GridRow = { clinic_id: string; clinic_name: string; b30: number; b60: number; b90: number; lots: number };
export type ExpiringResponse = {
  window: number;
  kpis: { le30: number; le60: number; le90: number; transferable_usd: number };
  grid: GridRow[];
  lots: ExpiringLot[];
  candidates: TransferCandidate[];
};

export type TransferRequest = {
  transfer_id: string; from_clinic_id: string; from_clinic_name: string; to_clinic_id: string; to_clinic_name: string; ndc: string;
  drug_name: string | null; lot_number: string | null; lot_record_id: string | null; quantity: number; value_usd: number;
  requested_by: string | null; requested_date: string | null; status: string; received_date: string | null; cold_chain: boolean;
  audit_trail: AuditEntry[];
};

export type WastageRow = {
  wastage_id: string; clinic_id: string; clinic_name: string; ndc: string; drug_name: string; supplier_id: string | null;
  supplier_name: string | null; lot_number: string | null; expiration_date: string | null; quantity: number; unit_cost_usd: number | null;
  wastage_cost_usd: number; reason: string; wastage_date: string | null; logged_date: string | null; logged_by: string | null;
  logged_by_role: string | null; log_status: string; source_system: string | null; days_late: number | null; is_incomplete: boolean;
  policy_id: string | null; filing_deadline: string | null; deadline_days_left: number | null; is_claimable: boolean;
  claimable_amount_usd: number; claim_id: string | null; claim_status: string; photo_filename: string | null; notes: string | null;
};
export type WastageDetail = WastageRow & {
  audit_trail: AuditEntry[]; discovered_date: string | null; approved_by: string | null; approved_date: string | null;
  filing_window_days: number | null; claim_amount_usd: number | null; credited_amount_usd: number | null; denial_reason: string | null;
};
export type WastageKpis = {
  pending_review: number; incomplete: number; pending_usd: number; deadline_soon: number; late_clinics: string[];
  late_avg_days: number | null; others_avg_days: number | null;
  by_clinic: Array<{ clinic_id: string; clinic_name: string; avg_days: number; n: number }>;
};
export type PolicyDecision = {
  ndc: string; drug_name: string; supplier_id: string | null; supplier_name: string | null; policy_id: string | null;
  revision: number | null; filing_window_days: number | null; reference_date: string; filing_deadline: string | null;
  days_to_deadline: number | null; is_claimable: boolean; credit_pct: number; partial_vial_creditable: boolean;
  unit_cost_usd: number; warning: string | null;
};
export type CreatedWastage = {
  wastage_id: string; wastage_cost_usd: number; claimable_amount_usd: number; policy: PolicyDecision;
  inventory_adjusted: { lot_record_id: string; quantity_on_hand: number } | null;
};

export type ClaimRow = {
  claim_id: string; wastage_id: string | null; supplier_id: string; supplier_name: string; clinic_id: string; clinic_name: string;
  ndc: string; drug_name: string; lot_number: string | null; claim_amount_usd: number; credited_amount_usd: number; status: string;
  created_date: string | null; submitted_date: string | null; approved_date: string | null; credited_date: string | null;
  denied_date: string | null; days_open: number | null; denial_reason: string | null; policy_id: string | null; batch_id: string | null;
};
export type ClaimDetail = ClaimRow & {
  audit_trail: AuditEntry[]; supplier_emails: EmailEntry[]; claims_contact: string | null; created_by: string | null;
  wastage_log: WastageDetail | null;
};
export type ClaimsSummary = {
  statuses: Array<{ status: string; n: number; usd: number }>;
  kpis: {
    claimed_usd: number; credited_usd: number; outstanding_usd: number; denied_usd: number; avg_days_to_credit: number | null;
    vantage_avg_days_to_credit: number | null; others_avg_days_to_credit: number | null;
  };
  recovery: Array<{ supplier_id: string; supplier_name: string; before: number | null; since: number | null; since_denied: number; since_missed: number }>;
};

export type ActivityEvent = {
  at: string; by: string; role: string | null; action: string; notes: string | null; tool: string | null; entity: string; entity_id: string;
};
