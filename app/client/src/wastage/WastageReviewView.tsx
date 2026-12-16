/**
 * Wastage Review — Maya's approval queue: pending + incomplete logs, with
 * days-late (Riverside / Lakeview ≈ 23 d vs ≈ 4 d elsewhere) and the supplier
 * filing deadline (red when ≤ 7 d with no claim). Drawer: detail + audit
 * timeline + Approve / Reject / Approve & draft claim.
 */
import { useMemo, useState } from 'react';
import { useApi, apiSend, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import { usePulseOnChange } from '@/lib/usePulseOnChange';
import type { WastageDetail, WastageKpis, WastageRow } from '@/shared/types';
import {
  AuditTimeline, Btn, Card, DaysPill, DetailGrid, Drawer, Empty, ErrorBox, KpiCard, Loading, PageHeader, StatusPill,
  inputCls, reasonLabel, sourceLabel, usd, usd2,
} from '@/shared/ui';

type Filter = 'all' | 'pending' | 'incomplete' | 'deadline';

export function WastageReviewView() {
  const { scopeClinic } = useRole();
  const kpis = useApi<WastageKpis>(`/api/wastage/kpis${qs({ clinic: scopeClinic })}`);
  const list = useApi<WastageRow[]>(`/api/wastage${qs({ queue: 'review', clinic: scopeClinic, limit: 400 })}`);
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const k = kpis.data;

  const rows = useMemo(() => {
    const all = list.data ?? [];
    switch (filter) {
      case 'pending':
        return all.filter((w) => w.log_status === 'pending_review');
      case 'incomplete':
        return all.filter((w) => w.is_incomplete);
      case 'deadline':
        return all.filter((w) => !w.claim_id && w.is_claimable && w.deadline_days_left !== null && w.deadline_days_left >= 0 && w.deadline_days_left <= 7);
      default:
        return all;
    }
  }, [list.data, filter]);

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-6">
      <PageHeader
        eyebrow="Manager approvals"
        title="Wastage Review"
        subtitle="Pending and incomplete wastage logs. Late logs push claims outside the supplier filing window — Vantage’s is now 30 days after expiration."
      />
      {(kpis.error || list.error) && <ErrorBox error={(kpis.error || list.error)!} onRetry={() => { kpis.reload(); list.reload(); }} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <KpiCard label="Pending review" value={k ? String(k.pending_review) : '—'} sub={k ? `${usd(k.pending_usd)} of wastage` : ''} tone="warning" active={filter === 'pending'} onClick={() => setFilter(filter === 'pending' ? 'all' : 'pending')} />
        <KpiCard label="Incomplete (missing lot / cost)" value={k ? String(k.incomplete) : '—'} sub="supplier denies without lot documentation" active={filter === 'incomplete'} onClick={() => setFilter(filter === 'incomplete' ? 'all' : 'incomplete')} />
        <KpiCard
          label="Avg days expiry → log"
          value={k?.late_avg_days ? `${k.late_avg_days.toFixed(1)} d` : '—'}
          sub={k ? `${k.late_clinics.join(' + ') || 'late clinics'} vs ${k.others_avg_days?.toFixed(1) ?? '—'} d everyone else` : ''}
          tone="danger"
        />
        <KpiCard label="Filing deadline ≤ 7 d, no claim" value={k ? String(k.deadline_soon) : '—'} sub="ask the assistant to draft claims" tone={k && k.deadline_soon > 0 ? 'danger' : 'success'} active={filter === 'deadline'} onClick={() => setFilter(filter === 'deadline' ? 'all' : 'deadline')} />
      </div>

      {k && (
        <Card title="Days from expiry to log, by clinic" className="mb-5">
          <div className="space-y-1.5">
            {k.by_clinic.map((c) => {
              const w = Math.min(100, (c.avg_days / 30) * 100);
              const late = c.avg_days > 14;
              return (
                <div key={c.clinic_id} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 truncate">{c.clinic_name}</span>
                  <div className="flex-1 h-3 rounded-full bg-muted overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${w}%`, background: late ? 'var(--destructive)' : 'var(--primary-light)' }} />
                  </div>
                  <span className={`w-14 text-right tabular-nums ${late ? 'text-[var(--destructive)] font-semibold' : ''}`}>{c.avg_days.toFixed(1)} d</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card title={`Review queue · ${rows.length} logs`} flush>
        {list.loading && !list.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>Nothing to review for this filter.</Empty>
        ) : (
          <div className="overflow-x-auto max-h-[640px]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card z-10">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                  <th className="px-3 py-2">Log</th>
                  <th className="px-3 py-2">Clinic</th>
                  <th className="px-3 py-2">Drug</th>
                  <th className="px-3 py-2">Lot</th>
                  <th className="px-3 py-2">Expired</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Cost</th>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Logged by</th>
                  <th className="px-3 py-2">Logged</th>
                  <th className="px-3 py-2">Days late</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2">Filing deadline</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((w) => (
                  <ReviewRow key={w.wastage_id} w={w} onOpen={() => setSelected(w.wastage_id)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <WastageDrawer id={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function ReviewRow({ w, onOpen }: { w: WastageRow; onOpen: () => void }) {
  const pulse = usePulseOnChange(`${w.log_status}|${w.claim_status}`);
  const deadlineRed = !w.claim_id && w.is_claimable && w.deadline_days_left !== null && w.deadline_days_left <= 7;
  return (
    <tr onClick={onOpen} className={`border-b border-border/60 hover:bg-muted/50 cursor-pointer ${pulse ? 'animate-pulse-row' : ''}`}>
      <td className="px-3 py-2 font-mono text-xs">{w.wastage_id}</td>
      <td className="px-3 py-2 whitespace-nowrap">{w.clinic_name}</td>
      <td className="px-3 py-2 font-medium">{w.drug_name}</td>
      <td className="px-3 py-2 font-mono text-xs">{w.lot_number ?? <span className="text-[var(--destructive)] font-sans font-medium">missing</span>}</td>
      <td className="px-3 py-2 whitespace-nowrap">{w.expiration_date}</td>
      <td className="px-3 py-2 text-right tabular-nums">{w.quantity}</td>
      <td className="px-3 py-2 text-right tabular-nums">{w.unit_cost_usd === null ? <span className="text-[var(--destructive)]">no unit cost</span> : usd(w.wastage_cost_usd)}</td>
      <td className="px-3 py-2 whitespace-nowrap">{reasonLabel(w.reason)}</td>
      <td className="px-3 py-2 whitespace-nowrap text-xs">{w.logged_by}</td>
      <td className="px-3 py-2 whitespace-nowrap">{w.logged_date}</td>
      <td className="px-3 py-2">{w.days_late === null ? '—' : <span className={w.days_late > 14 ? 'font-semibold text-[var(--destructive)]' : ''}>{w.days_late} d</span>}</td>
      <td className="px-3 py-2 whitespace-nowrap text-xs">{sourceLabel(w.source_system)}</td>
      <td className="px-3 py-2 whitespace-nowrap">
        {w.filing_deadline ?? '—'}{' '}
        {deadlineRed && <DaysPill days={w.deadline_days_left} redAt={7} suffix=" d" />}
      </td>
      <td className="px-3 py-2 space-x-1 whitespace-nowrap">
        <StatusPill status={w.log_status} pulse={pulse} />
        {w.claim_id && <StatusPill status={w.claim_status} />}
      </td>
    </tr>
  );
}

export function WastageDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { canApprove } = useRole();
  const detail = useApi<WastageDetail>(id ? `/api/wastage/${id}` : null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const w = id && detail.data?.wastage_id === id ? detail.data : null;

  async function decide(action: 'approve' | 'reject' | 'approve_draft') {
    if (!id) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const r = await apiSend<{ log_status: string; claim_id: string | null }>('POST', `/api/wastage/${id}/decide`, { action, reason: action === 'reject' ? reason : null });
      setMsg(action === 'approve_draft' && r.claim_id ? `Approved · Draft claim ${r.claim_id} created` : `Log ${r.log_status}`);
      setRejecting(false);
      setReason('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer open={!!id} onClose={onClose} title={w ? `${w.wastage_id} · ${w.drug_name}` : id ?? ''} subtitle={w ? `${w.clinic_name} · ${reasonLabel(w.reason)} · ${sourceLabel(w.source_system)}` : undefined}>
      {!w ? (
        detail.error ? <ErrorBox error={detail.error} /> : <Loading />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <StatusPill status={w.log_status} />
            <StatusPill status={w.claim_status} />
            {w.is_incomplete && <span className="rounded-full bg-[var(--danger-subtle)] px-2 py-0.5 text-[11px] text-[var(--danger-subtle-foreground)]">Incomplete</span>}
          </div>
          <DetailGrid
            items={[
              ['NDC', <span className="font-mono">{w.ndc}</span>],
              ['Lot', w.lot_number ?? 'missing'],
              ['Expiration', w.expiration_date],
              ['Quantity', w.quantity],
              ['Unit cost', usd2(w.unit_cost_usd)],
              ['Wastage cost', usd2(w.wastage_cost_usd)],
              ['Discovered', w.discovered_date],
              ['Logged', `${w.logged_date} (${w.days_late ?? '—'} d after expiry)`],
              ['Logged by', `${w.logged_by ?? '—'} · ${w.logged_by_role ?? ''}`],
              ['Photo', w.photo_filename ?? 'none'],
              ['Supplier', w.supplier_name],
              ['Policy', `${w.policy_id ?? '—'} · ${w.filing_window_days ?? '—'}-day window`],
              ['Filing deadline', <span className={w.deadline_days_left !== null && w.deadline_days_left <= 7 && !w.claim_id ? 'text-[var(--destructive)] font-semibold' : ''}>{w.filing_deadline} ({w.deadline_days_left} d)</span>],
              ['Claimable', w.is_claimable ? usd2(w.claimable_amount_usd) : 'not creditable'],
              ['Claim', w.claim_id ? `${w.claim_id} · ${w.claim_status}` : 'none'],
              ['Approved by', w.approved_by ? `${w.approved_by} · ${w.approved_date}` : '—'],
            ]}
          />
          {w.notes && <div className="rounded-md bg-muted px-3 py-2 text-sm">{w.notes}</div>}

          <div className="rounded-lg border border-border p-3 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Manager actions</div>
            {!canApprove && <div className="text-xs text-muted-foreground">Switch to the Pharmacy Ops Manager role to approve.</div>}
            <div className="flex flex-wrap gap-2">
              <Btn variant="success" onClick={() => decide('approve')} disabled={!canApprove || busy || w.log_status !== 'pending_review'}>Approve</Btn>
              <Btn onClick={() => decide('approve_draft')} disabled={!canApprove || busy || !w.is_claimable || !!w.claim_id}>Approve & draft claim</Btn>
              <Btn variant="outline" onClick={() => setRejecting(!rejecting)} disabled={!canApprove || busy || w.log_status === 'rejected'}>Reject…</Btn>
            </div>
            {rejecting && (
              <div className="flex gap-2">
                <input className={inputCls} placeholder="Rejection reason (e.g. duplicate entry)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <Btn variant="danger" onClick={() => decide('reject')} disabled={!reason || busy}>Reject</Btn>
              </div>
            )}
            {error && <ErrorBox error={error} />}
            {msg && <div className="text-sm text-[var(--success)] font-medium">{msg}</div>}
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Audit timeline</div>
            <AuditTimeline entries={w.audit_trail} />
          </div>
        </>
      )}
    </Drawer>
  );
}
