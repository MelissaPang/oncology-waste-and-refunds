/**
 * Refund Claims tracker — Draft → Submitted → Approved → Credited / Denied.
 * Status pills (count + $, click = filter), KPIs (outstanding ≈ $115K, days to
 * credit Vantage ≈ 65 vs ≈ 38), supplier recovery strip (Vantage ≈ 78% → 0%),
 * claims table and a drawer with the linked wastage log, supplier emails and
 * the audit timeline + manager status actions.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { apiSend, useApi, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import { usePulseOnChange } from '@/lib/usePulseOnChange';
import type { ClaimDetail, ClaimRow, ClaimsSummary, ReferenceData } from '@/shared/types';
import {
  AuditTimeline, Btn, Card, DetailGrid, Drawer, Empty, ErrorBox, Field, KpiCard, Loading, PageHeader, StatusPill,
  inputCls, pct, reasonLabel, usd, usd2, usdK,
} from '@/shared/ui';

const STATUS_FLOW = ['Draft', 'Submitted', 'Approved', 'Credited', 'Denied'];
const DENIAL_REASONS = ['Filed outside return window', 'Partial-vial waste not eligible', 'Missing lot documentation', 'Product not purchased from supplier'];

export function ClaimsView() {
  const { scopeClinic } = useRole();
  const [params, setParams] = useSearchParams();
  const [supplier, setSupplier] = useState('');
  const [clinic, setClinic] = useState('');
  const status = params.get('status') ?? '';
  const [selected, setSelected] = useState<string | null>(null);
  const ref = useApi<ReferenceData>('/api/reference');
  const effectiveClinic = scopeClinic ?? clinic;
  const summary = useApi<ClaimsSummary>(`/api/claims/summary${qs({ supplier, clinic: effectiveClinic })}`);
  const list = useApi<ClaimRow[]>(`/api/claims${qs({ supplier, clinic: effectiveClinic, status })}`);
  const k = summary.data?.kpis;
  const setStatus = (s: string) => {
    const p = new URLSearchParams(params);
    if (s) p.set('status', s);
    else p.delete('status');
    setParams(p, { replace: true });
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-6">
      <PageHeader
        eyebrow="Supplier credits"
        title="Refund Claims"
        subtitle="Every supplier credit claim from draft to credit. Outstanding = Submitted + Approved, awaiting credit."
        right={
          <div className="flex gap-2">
            <select className={inputCls} value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">All suppliers</option>
              {(ref.data?.suppliers ?? []).map((s) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name}</option>)}
            </select>
            {!scopeClinic && (
              <select className={inputCls} value={clinic} onChange={(e) => setClinic(e.target.value)}>
                <option value="">All clinics</option>
                {(ref.data?.clinics ?? []).map((c) => <option key={c.clinic_id} value={c.clinic_id}>{c.clinic_name}</option>)}
              </select>
            )}
          </div>
        }
      />
      {(summary.error || list.error) && <ErrorBox error={(summary.error || list.error)!} onRetry={() => { summary.reload(); list.reload(); }} />}

      {/* Status flow */}
      <div className="flex flex-wrap items-stretch gap-1.5 mb-5">
        {(summary.data?.statuses ?? STATUS_FLOW.map((s) => ({ status: s, n: 0, usd: 0 }))).map((s, i) => (
          <div key={s.status} className="flex items-center gap-1.5">
            {i > 0 && i < 4 && <ChevronRight className="size-4 text-muted-foreground" />}
            {i === 4 && <span className="text-xs text-muted-foreground px-1">/</span>}
            <StatusStep s={s} active={status === s.status} onClick={() => setStatus(status === s.status ? '' : s.status)} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        <KpiCard label="Claimed" value={usdK(k?.claimed_usd)} />
        <KpiCard label="Credited" value={usdK(k?.credited_usd)} tone="success" />
        <KpiCard label="Outstanding" value={usdK(k?.outstanding_usd)} sub="Submitted + Approved" tone="primary" />
        <KpiCard label="Denied" value={usdK(k?.denied_usd)} tone="danger" />
        <KpiCard
          label="Avg days to credit"
          value={k?.avg_days_to_credit ? `${Math.round(k.avg_days_to_credit)} d` : '—'}
          sub={k ? `Vantage ${k.vantage_avg_days_to_credit ? Math.round(k.vantage_avg_days_to_credit) : '—'} d · others ${k.others_avg_days_to_credit ? Math.round(k.others_avg_days_to_credit) : '—'} d` : ''}
        />
      </div>

      {/* Supplier recovery strip */}
      <Card title="Recovery rate by supplier — before vs since Sep 1 (credited ÷ credited + denied + never claimed)" className="mb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {(summary.data?.recovery ?? []).map((r) => {
            const collapsed = r.before !== null && r.since !== null && r.since < 0.2;
            return (
              <button
                key={r.supplier_id}
                onClick={() => setSupplier(supplier === r.supplier_id ? '' : r.supplier_id)}
                className={`text-left rounded-lg border p-3 ${collapsed ? 'border-[var(--destructive)] bg-[var(--danger-subtle)]' : 'border-border'} ${supplier === r.supplier_id ? 'ring-2 ring-[var(--primary)]' : ''}`}
              >
                <div className="text-xs font-semibold truncate">{r.supplier_name}</div>
                <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                  <span className="text-lg font-semibold">{pct(r.before)}</span>
                  <span className="text-muted-foreground">→</span>
                  <span className={`text-lg font-semibold ${collapsed ? 'text-[var(--destructive)]' : ''}`}>{pct(r.since)}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  since Sep: {usdK(r.since_denied)} denied · {usdK(r.since_missed)} never claimed
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Card title={`Claims${status ? ` · ${status}` : ''} · ${list.data?.length ?? 0}`} flush>
        {list.loading && !list.data ? (
          <Loading />
        ) : (list.data ?? []).length === 0 ? (
          <Empty>No claims match these filters.</Empty>
        ) : (
          <div className="overflow-x-auto max-h-[640px]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card z-10">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                  <th className="px-3 py-2">Claim</th>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Clinic</th>
                  <th className="px-3 py-2">Drug</th>
                  <th className="px-3 py-2">Lot</th>
                  <th className="px-3 py-2 text-right">Claim $</th>
                  <th className="px-3 py-2 text-right">Credited $</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Created</th>
                  <th className="px-3 py-2">Submitted</th>
                  <th className="px-3 py-2">Approved</th>
                  <th className="px-3 py-2">Credited / denied</th>
                  <th className="px-3 py-2 text-right">Days open</th>
                  <th className="px-3 py-2">Denial reason</th>
                </tr>
              </thead>
              <tbody>
                {(list.data ?? []).map((c) => <ClaimTr key={c.claim_id} c={c} onOpen={() => setSelected(c.claim_id)} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ClaimDrawer id={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function StatusStep({ s, active, onClick }: { s: { status: string; n: number; usd: number }; active: boolean; onClick: () => void }) {
  const pulse = usePulseOnChange(s.n);
  return (
    <button onClick={onClick} className={`rounded-xl border bg-card px-4 py-2 text-left min-w-[130px] transition-all ${active ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]' : 'border-border hover:border-[var(--primary-light)]'} ${pulse ? 'animate-pulse-ring' : ''}`}>
      <StatusPill status={s.status} />
      <div className="mt-1 text-lg font-semibold tabular-nums">{s.n}</div>
      <div className="text-xs text-muted-foreground tabular-nums">{usd(s.usd)}</div>
    </button>
  );
}

function ClaimTr({ c, onOpen }: { c: ClaimRow; onOpen: () => void }) {
  const pulse = usePulseOnChange(c.status);
  return (
    <tr onClick={onOpen} className={`border-b border-border/60 hover:bg-muted/50 cursor-pointer ${pulse ? 'animate-pulse-row' : ''}`}>
      <td className="px-3 py-2 font-mono text-xs">{c.claim_id}{c.batch_id && <div className="text-[10px] text-muted-foreground">{c.batch_id}</div>}</td>
      <td className="px-3 py-2 whitespace-nowrap">{c.supplier_name}</td>
      <td className="px-3 py-2 whitespace-nowrap">{c.clinic_name}</td>
      <td className="px-3 py-2 font-medium">{c.drug_name}</td>
      <td className="px-3 py-2 font-mono text-xs">{c.lot_number ?? '—'}</td>
      <td className="px-3 py-2 text-right tabular-nums">{usd(c.claim_amount_usd)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{c.status === 'Credited' ? usd(c.credited_amount_usd) : '—'}</td>
      <td className="px-3 py-2"><StatusPill status={c.status} pulse={pulse} /></td>
      <td className="px-3 py-2 whitespace-nowrap">{c.created_date ?? '—'}</td>
      <td className="px-3 py-2 whitespace-nowrap">{c.submitted_date ?? '—'}</td>
      <td className="px-3 py-2 whitespace-nowrap">{c.approved_date ?? '—'}</td>
      <td className="px-3 py-2 whitespace-nowrap">{c.credited_date ?? c.denied_date ?? '—'}</td>
      <td className="px-3 py-2 text-right tabular-nums">{c.days_open ?? '—'}</td>
      <td className="px-3 py-2 text-xs">{c.denial_reason ?? ''}</td>
    </tr>
  );
}

function ClaimDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { canApprove } = useRole();
  const detail = useApi<ClaimDetail>(id ? `/api/claims/${id}` : null);
  const c = id && detail.data?.claim_id === id ? detail.data : null;
  const [denyReason, setDenyReason] = useState(DENIAL_REASONS[0]);
  const [credit, setCredit] = useState('');
  const [creditDate, setCreditDate] = useState('2026-12-16');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (c) setCredit(String(c.claim_amount_usd));
    setError(null);
  }, [c?.claim_id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: 'submit' | 'approve' | 'deny' | 'credit') {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await apiSend('POST', `/api/claims/${id}/action`, {
        action,
        reason: action === 'deny' ? denyReason : null,
        credited_amount_usd: action === 'credit' ? credit : undefined,
        credited_date: action === 'credit' ? creditDate : undefined,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const w = c?.wastage_log;
  return (
    <Drawer open={!!id} onClose={onClose} title={c ? `${c.claim_id} · ${c.supplier_name}` : id ?? ''} subtitle={c ? `${c.clinic_name} · ${c.drug_name} · policy ${c.policy_id ?? '—'}` : undefined}>
      {!c ? (
        detail.error ? <ErrorBox error={detail.error} /> : <Loading />
      ) : (
        <>
          <div className="flex items-center gap-2">
            <StatusPill status={c.status} />
            {c.batch_id && <span className="text-xs text-muted-foreground">batch {c.batch_id}</span>}
          </div>
          <DetailGrid
            items={[
              ['Claim amount', usd2(c.claim_amount_usd)],
              ['Credited', c.status === 'Credited' ? usd2(c.credited_amount_usd) : '—'],
              ['Created', `${c.created_date ?? '—'} · ${c.created_by ?? ''}`],
              ['Submitted', c.submitted_date],
              ['Approved', c.approved_date],
              ['Credited / denied', c.credited_date ?? c.denied_date],
              ['Days open', c.days_open],
              ['Supplier contact', c.claims_contact],
              ['Denial reason', c.denial_reason],
            ]}
          />

          {w && (
            <div className="rounded-lg border border-border p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Linked wastage log · {w.wastage_id}</div>
              <DetailGrid
                items={[
                  ['Lot', w.lot_number ?? 'missing'],
                  ['Expiration', w.expiration_date],
                  ['Reason', reasonLabel(w.reason)],
                  ['Qty × unit cost', `${w.quantity} × ${usd2(w.unit_cost_usd)}`],
                  ['Logged', `${w.logged_date} (${w.days_late ?? '—'} d after expiry)`],
                  ['Filing deadline', `${w.filing_deadline} · ${w.filing_window_days}-day window`],
                ]}
              />
            </div>
          )}

          <div className="rounded-lg border border-border p-3 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Manager actions</div>
            {!canApprove && <div className="text-xs text-muted-foreground">Read-only for this role.</div>}
            {c.status === 'Draft' && <Btn onClick={() => act('submit')} disabled={!canApprove || busy}>Submit to supplier</Btn>}
            {c.status === 'Submitted' && (
              <div className="flex flex-wrap gap-2 items-end">
                <Btn variant="success" onClick={() => act('approve')} disabled={!canApprove || busy}>Mark approved</Btn>
                <select className={`${inputCls} max-w-64`} value={denyReason} onChange={(e) => setDenyReason(e.target.value)} disabled={!canApprove}>
                  {DENIAL_REASONS.map((r) => <option key={r}>{r}</option>)}
                </select>
                <Btn variant="danger" onClick={() => act('deny')} disabled={!canApprove || busy}>Mark denied</Btn>
              </div>
            )}
            {c.status === 'Approved' && (
              <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                <Field label="Credited amount"><input type="number" step="0.01" className={inputCls} value={credit} onChange={(e) => setCredit(e.target.value)} disabled={!canApprove} /></Field>
                <Field label="Credit date"><input type="date" className={inputCls} value={creditDate} onChange={(e) => setCreditDate(e.target.value)} disabled={!canApprove} /></Field>
                <Btn variant="success" onClick={() => act('credit')} disabled={!canApprove || busy}>Record credit</Btn>
              </div>
            )}
            {(c.status === 'Credited' || c.status === 'Denied') && <div className="text-sm text-muted-foreground">Closed — {c.status.toLowerCase()}.</div>}
            {error && <ErrorBox error={error} />}
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Audit timeline & supplier emails</div>
            <AuditTimeline entries={c.audit_trail} emails={c.supplier_emails} />
          </div>
        </>
      )}
    </Drawer>
  );
}
