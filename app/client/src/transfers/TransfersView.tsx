/**
 * Transfers — recommended moves (gold_transfer_candidates) + the inter-clinic
 * transfer request log: requested → in_transit → received (or cancelled).
 * Manager approves & ships; the receiving clinic receives (moves on-hand
 * quantity between clinics in Lakebase `inventory_lots`).
 */
import { useState } from 'react';
import { ArrowRight, Snowflake } from 'lucide-react';
import { apiSend, useApi, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import { usePulseOnChange } from '@/lib/usePulseOnChange';
import type { TransferCandidate, TransferRequest } from '@/shared/types';
import { AuditTimeline, Btn, Card, DaysPill, Drawer, Empty, ErrorBox, KpiCard, Loading, PageHeader, StatusPill, usd, usdK } from '@/shared/ui';
import { TransferModal, type TransferDraft } from './TransferModal';

export function TransfersView() {
  const { scopeClinic, canWrite, canApprove } = useRole();
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi<{ requests: TransferRequest[]; candidates: TransferCandidate[] }>(
    `/api/transfers${qs({ clinic: scopeClinic, status })}`,
  );
  const [draft, setDraft] = useState<TransferDraft | null>(null);
  const [selected, setSelected] = useState<TransferRequest | null>(null);
  const [actError, setActError] = useState<string | null>(null);

  const reqs = data?.requests ?? [];
  const open = reqs.filter((r) => r.status === 'requested' || r.status === 'in_transit');
  const openCands = (data?.candidates ?? []).filter((c) => !c.transfer_id);

  async function act(id: string, action: 'ship' | 'receive' | 'cancel') {
    setActError(null);
    try {
      await apiSend('POST', `/api/transfers/${id}/action`, { action });
    } catch (e) {
      setActError((e as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-6">
      <PageHeader
        eyebrow="Inter-clinic"
        title="Transfers"
        subtitle="Lots ≤ 90 days to expiry with surplus must be offered for transfer (SOP PHM-121). Cold-chain shipping for biologics."
      />
      {(error || actError) && <ErrorBox error={(error || actError)!} onRetry={reload} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <KpiCard label="Recommended, not yet requested" value={usdK(openCands.reduce((s, c) => s + c.transfer_value_usd, 0))} sub={`${openCands.length} lots`} tone="warning" />
        <KpiCard label="Requested" value={String(reqs.filter((r) => r.status === 'requested').length)} onClick={() => setStatus(status === 'requested' ? '' : 'requested')} active={status === 'requested'} />
        <KpiCard label="In transit" value={String(reqs.filter((r) => r.status === 'in_transit').length)} tone="primary" onClick={() => setStatus(status === 'in_transit' ? '' : 'in_transit')} active={status === 'in_transit'} />
        <KpiCard label="Value in open transfers" value={usdK(open.reduce((s, r) => s + r.value_usd, 0))} tone="success" />
      </div>

      <Card title="Recommended moves" className="mb-5" flush>
        {loading && !data ? (
          <Loading />
        ) : (data?.candidates ?? []).length === 0 ? (
          <Empty>No recommendations.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Drug</th>
                  <th className="px-3 py-2">Lot</th>
                  <th className="px-3 py-2">From → to</th>
                  <th className="px-3 py-2">Days left</th>
                  <th className="px-3 py-2 text-right">Units</th>
                  <th className="px-3 py-2 text-right">Dest. usage / wk</th>
                  <th className="px-3 py-2 text-right">Value saved</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {(data?.candidates ?? []).map((c) => (
                  <tr key={c.priority_rank} className="border-b border-border/60">
                    <td className="px-3 py-2 font-semibold">{c.priority_rank}</td>
                    <td className="px-3 py-2 font-medium">{c.drug_name}</td>
                    <td className="px-3 py-2 font-mono text-xs">{c.lot_number}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{c.from_clinic_name} <ArrowRight className="inline size-3" /> <span className="font-medium text-[var(--primary)]">{c.to_clinic_name}</span></td>
                    <td className="px-3 py-2"><DaysPill days={c.days_left} /></td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.transfer_units}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.to_clinic_avg_weekly_usage?.toFixed(1) ?? '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{usd(c.transfer_value_usd)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {c.transfer_id ? (
                        <span className="text-xs">{c.transfer_id} <StatusPill status={c.transfer_status ?? 'requested'} /></span>
                      ) : (
                        <Btn
                          size="sm"
                          disabled={!canWrite}
                          onClick={() =>
                            setDraft({
                              lot_record_id: c.lot_record_id, ndc: c.ndc, drug_name: c.drug_name ?? c.ndc, lot_number: c.lot_number,
                              from_clinic_id: c.from_clinic_id, from_clinic_name: c.from_clinic_name,
                              quantity_on_hand: c.surplus_units ?? c.transfer_units, unit_cost_usd: c.unit_cost_usd ?? 0,
                              expiration_date: c.expiration_date, days_left: c.days_left, drug_form: c.drug_form,
                              suggested_clinic_id: c.to_clinic_id, suggested_units: c.transfer_units,
                            })
                          }
                        >
                          Request transfer
                        </Btn>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title={`Transfer requests${status ? ` · ${status.replace('_', ' ')}` : ''} · ${reqs.length}`} flush>
        {reqs.length === 0 && !loading ? (
          <Empty>No transfer requests.</Empty>
        ) : (
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card z-10">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                  <th className="px-3 py-2">Transfer</th>
                  <th className="px-3 py-2">From → to</th>
                  <th className="px-3 py-2">Drug</th>
                  <th className="px-3 py-2">Lot</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Value</th>
                  <th className="px-3 py-2">Requested by</th>
                  <th className="px-3 py-2">Requested</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {reqs.map((r) => (
                  <TransferTr key={r.transfer_id} r={r} onOpen={() => setSelected(r)} canApprove={canApprove} canWrite={canWrite} onAct={act} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <TransferModal draft={draft} onClose={() => setDraft(null)} />
      <Drawer open={!!selected} onClose={() => setSelected(null)} title={selected ? `${selected.transfer_id} · ${selected.drug_name}` : ''} subtitle={selected ? `${selected.from_clinic_name} → ${selected.to_clinic_name}` : undefined}>
        {selected && (
          <>
            <div className="flex gap-2 items-center">
              <StatusPill status={(reqs.find((r) => r.transfer_id === selected.transfer_id) ?? selected).status} />
              {selected.cold_chain && <span className="inline-flex items-center gap-1 text-xs text-[var(--primary)]"><Snowflake className="size-3.5" /> cold chain</span>}
            </div>
            <AuditTimeline entries={(reqs.find((r) => r.transfer_id === selected.transfer_id) ?? selected).audit_trail} />
          </>
        )}
      </Drawer>
    </div>
  );
}

function TransferTr({ r, onOpen, onAct, canApprove, canWrite }: { r: TransferRequest; onOpen: () => void; onAct: (id: string, a: 'ship' | 'receive' | 'cancel') => void; canApprove: boolean; canWrite: boolean }) {
  const pulse = usePulseOnChange(r.status);
  return (
    <tr className={`border-b border-border/60 hover:bg-muted/50 ${pulse ? 'animate-pulse-row' : ''}`}>
      <td className="px-3 py-2 font-mono text-xs cursor-pointer text-[var(--primary)]" onClick={onOpen}>{r.transfer_id}</td>
      <td className="px-3 py-2 whitespace-nowrap">{r.from_clinic_name} <ArrowRight className="inline size-3" /> {r.to_clinic_name}</td>
      <td className="px-3 py-2 font-medium">{r.drug_name}{r.cold_chain && <Snowflake className="inline ml-1 size-3 text-[var(--primary-light)]" />}</td>
      <td className="px-3 py-2 font-mono text-xs">{r.lot_number ?? '—'}</td>
      <td className="px-3 py-2 text-right tabular-nums">{r.quantity}</td>
      <td className="px-3 py-2 text-right tabular-nums">{usd(r.value_usd)}</td>
      <td className="px-3 py-2 text-xs">{r.requested_by}</td>
      <td className="px-3 py-2 whitespace-nowrap">{r.requested_date}</td>
      <td className="px-3 py-2"><StatusPill status={r.status} pulse={pulse} /></td>
      <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
        {r.status === 'requested' && <Btn size="sm" onClick={() => onAct(r.transfer_id, 'ship')} disabled={!canApprove}>Approve / Ship</Btn>}
        {r.status === 'in_transit' && <Btn size="sm" variant="success" onClick={() => onAct(r.transfer_id, 'receive')} disabled={!canWrite}>Receive</Btn>}
        {(r.status === 'requested' || r.status === 'in_transit') && <Btn size="sm" variant="ghost" onClick={() => onAct(r.transfer_id, 'cancel')} disabled={!canWrite}>Cancel</Btn>}
      </td>
    </tr>
  );
}
