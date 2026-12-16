/**
 * Expiring Soon — the visual hook: a clinic × 30/60/90-day heat strip where
 * Riverside and Lakeview glow red, the lot table, and a ranked
 * "Move these first" rail with one-click transfer requests.
 */
import { useMemo, useState } from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import { useApi, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import type { ExpiringLot, ExpiringResponse, ReferenceData, TransferCandidate } from '@/shared/types';
import { Btn, Card, DaysPill, Empty, ErrorBox, KpiCard, Loading, PageHeader, StatusPill, usd, usdK } from '@/shared/ui';
import { TransferModal, type TransferDraft } from '@/transfers/TransferModal';

const BUCKETS = [
  { key: 'b30', label: '0–30 days', color: 'var(--heat-30)' },
  { key: 'b60', label: '31–60 days', color: 'var(--heat-60)' },
  { key: 'b90', label: '61–90 days', color: 'var(--heat-90)' },
] as const;

export function ExpiringView() {
  const { scopeClinic, canWrite } = useRole();
  const ref = useApi<ReferenceData>('/api/reference');
  const [clinics, setClinics] = useState<string[]>([]);
  const [drugs, setDrugs] = useState<string[]>([]);
  const [win, setWindow] = useState<30 | 60 | 90>(90);
  const [bucketFilter, setBucketFilter] = useState<{ clinic: string; bucket: string } | null>(null);
  const [draft, setDraft] = useState<TransferDraft | null>(null);

  const clinicScope = scopeClinic ? [scopeClinic] : clinics;
  const { data, error, loading, reload } = useApi<ExpiringResponse>(
    `/api/expiring${qs({ clinic: clinicScope.join(','), ndc: drugs.join(","), window: win })}`,
  );

  const maxCell = useMemo(() => Math.max(1, ...(data?.grid ?? []).flatMap((g) => [g.b30, g.b60, g.b90])), [data]);

  const lots = useMemo(() => {
    const all = data?.lots ?? [];
    if (!bucketFilter) return all;
    return all.filter((l) => {
      if (l.clinic_id !== bucketFilter.clinic) return false;
      if (bucketFilter.bucket === 'b30') return l.days_left <= 30;
      if (bucketFilter.bucket === 'b60') return l.days_left > 30 && l.days_left <= 60;
      return l.days_left > 60;
    });
  }, [data, bucketFilter]);

  const openFromLot = (l: ExpiringLot) =>
    setDraft({
      lot_record_id: l.lot_record_id, ndc: l.ndc, drug_name: l.drug_name, lot_number: l.lot_number,
      from_clinic_id: l.clinic_id, from_clinic_name: l.clinic_name, quantity_on_hand: l.quantity_on_hand,
      unit_cost_usd: l.unit_cost_usd, expiration_date: l.expiration_date, days_left: l.days_left, drug_form: l.drug_form,
      suggested_clinic_id: l.suggested_clinic_id, suggested_units: l.suggested_units ?? (l.surplus_units || null),
    });
  const openFromCandidate = (c: TransferCandidate) => {
    const lot = data?.lots.find((l) => l.lot_record_id === c.lot_record_id);
    setDraft({
      lot_record_id: c.lot_record_id, ndc: c.ndc, drug_name: c.drug_name ?? c.ndc, lot_number: c.lot_number,
      from_clinic_id: c.from_clinic_id, from_clinic_name: c.from_clinic_name,
      quantity_on_hand: lot?.quantity_on_hand ?? c.surplus_units ?? c.transfer_units, unit_cost_usd: c.unit_cost_usd ?? 0,
      expiration_date: c.expiration_date, days_left: c.days_left, drug_form: c.drug_form,
      suggested_clinic_id: c.to_clinic_id, suggested_units: c.transfer_units,
    });
  };

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const visibleCandidates = (data?.candidates ?? []).slice(0, 7);

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 py-6">
      <PageHeader
        eyebrow="Inventory"
        title="Expiring Soon"
        subtitle="Lots expiring in the next 30 / 60 / 90 days across the network. Move surplus to clinics with demand before it becomes wastage."
        right={
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            {([30, 60, 90] as const).map((w) => (
              <button
                key={w}
                onClick={() => setWindow(w)}
                className={`px-3 py-1 text-sm rounded-md ${win === w ? 'bg-[var(--primary)] text-white' : 'text-muted-foreground hover:text-foreground'}`}
              >
                ≤ {w} days
              </button>
            ))}
          </div>
        }
      />

      {error && <ErrorBox error={error} onRetry={reload} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <KpiCard label="Expiring ≤ 30 days" value={usdK(data?.kpis.le30)} tone="danger" active={win === 30} onClick={() => setWindow(30)} />
        <KpiCard label="Expiring ≤ 60 days" value={usdK(data?.kpis.le60)} tone="warning" active={win === 60} onClick={() => setWindow(60)} />
        <KpiCard label="Expiring ≤ 90 days" value={usdK(data?.kpis.le90)} active={win === 90} onClick={() => setWindow(90)} />
        <KpiCard label="Transferable to clinics with demand" value={usdK(data?.kpis.transferable_usd)} sub={`${(data?.candidates ?? []).filter((c) => !c.transfer_id).length} open recommendations`} tone="success" />
      </div>

      {/* Filters */}
      {!scopeClinic && ref.data && (
        <div className="mb-4 space-y-2">
          <FilterChips label="Clinic" options={ref.data.clinics.map((c) => [c.clinic_id, c.clinic_name])} selected={clinics} onToggle={(v) => setClinics(toggle(clinics, v))} onClear={() => setClinics([])} />
          <FilterChips
            label="Drug"
            options={ref.data.drugs.filter((d) => d.unit_cost_usd > 1000).map((d) => [d.ndc, d.drug_name])}
            selected={drugs}
            onToggle={(v) => setDrugs(toggle(drugs, v))}
            onClear={() => setDrugs([])}
          />
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5 min-w-0">
          {/* Heat grid */}
          <Card
            title="$ at risk by clinic × days to expiry"
            right={bucketFilter ? <button className="text-xs text-[var(--primary)]" onClick={() => setBucketFilter(null)}>Clear cell filter</button> : <span className="text-xs text-muted-foreground">click a cell to filter the lots</span>}
          >
            {loading && !data ? (
              <Loading />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-separate border-spacing-1">
                  <thead>
                    <tr>
                      <th className="text-left text-xs font-medium text-muted-foreground px-1">Clinic</th>
                      {BUCKETS.map((b) => (
                        <th key={b.key} className="text-xs font-medium text-muted-foreground">{b.label}</th>
                      ))}
                      <th className="text-right text-xs font-medium text-muted-foreground px-1">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.grid ?? []).map((g) => {
                      const dim = clinicScope.length > 0 && !clinicScope.includes(g.clinic_id);
                      return (
                        <tr key={g.clinic_id} className={dim ? 'opacity-40' : ''}>
                          <td className="px-1 font-medium whitespace-nowrap">{g.clinic_name}</td>
                          {BUCKETS.map((b) => {
                            const v = g[b.key];
                            const intensity = v > 0 ? 0.12 + 0.88 * Math.sqrt(v / maxCell) : 0;
                            const active = bucketFilter?.clinic === g.clinic_id && bucketFilter.bucket === b.key;
                            return (
                              <td key={b.key} className="p-0">
                                <button
                                  onClick={() => setBucketFilter(active ? null : { clinic: g.clinic_id, bucket: b.key })}
                                  disabled={v === 0}
                                  className={`relative w-full h-10 rounded-md text-xs font-semibold tabular-nums overflow-hidden border ${active ? 'border-foreground' : 'border-transparent'}`}
                                  style={{ background: 'var(--muted)' }}
                                  title={`${g.clinic_name} · ${b.label}: ${usd(v)}`}
                                >
                                  <span className="absolute inset-0" style={{ background: b.color, opacity: intensity }} />
                                  <span className={`relative ${intensity > 0.55 ? 'text-white' : 'text-foreground'}`}>{v > 0 ? usdK(v) : '·'}</span>
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-1 text-right tabular-nums font-semibold">{usdK(g.b30 + g.b60 + g.b90)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Lot table */}
          <Card title={`Lots expiring ≤ ${win} days${bucketFilter ? ' · filtered' : ''}`} right={<span className="text-xs text-muted-foreground">{lots.length} lots</span>} flush>
            {lots.length === 0 && !loading ? (
              <Empty>No lots in this window.</Empty>
            ) : (
              <div className="overflow-x-auto max-h-[560px]">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card z-10">
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                      <th className="px-3 py-2">Clinic</th>
                      <th className="px-3 py-2">Drug / NDC</th>
                      <th className="px-3 py-2">Lot</th>
                      <th className="px-3 py-2">Expires</th>
                      <th className="px-3 py-2">Days left</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Unit cost</th>
                      <th className="px-3 py-2 text-right">$ at risk</th>
                      <th className="px-3 py-2 text-right">Surplus</th>
                      <th className="px-3 py-2">Suggested destination</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {lots.map((l) => (
                      <tr key={l.lot_record_id} className="border-b border-border/60 hover:bg-muted/50">
                        <td className="px-3 py-2 whitespace-nowrap">{l.clinic_name}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{l.drug_name}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">{l.ndc}</div>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{l.lot_number ?? '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{l.expiration_date}</td>
                        <td className="px-3 py-2"><DaysPill days={l.days_left} /></td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.quantity_on_hand}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{usd(l.unit_cost_usd)}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">{usd(l.value_at_risk_usd)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.surplus_units || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {l.transfer_id ? (
                            <span className="text-xs">{l.transfer_id} <StatusPill status="requested" /></span>
                          ) : l.suggested_clinic_name ? (
                            <span className="inline-flex items-center gap-1 text-[var(--primary)] font-medium"><ArrowRight className="size-3" />{l.suggested_clinic_name}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Btn size="sm" variant={l.suggested_clinic_name && !l.transfer_id ? 'primary' : 'outline'} onClick={() => openFromLot(l)} disabled={!canWrite || !!l.transfer_id}>
                            <Truck className="size-3.5" /> Transfer to another clinic
                          </Btn>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        {/* Right rail */}
        <Card title="Move these first" right={<span className="text-xs text-muted-foreground">ranked by $ saved</span>} className="h-fit xl:sticky xl:top-4" flush>
          {visibleCandidates.length === 0 && <Empty>No transfer recommendations for this filter.</Empty>}
          <ol className="divide-y divide-border">
            {visibleCandidates.map((c) => (
              <li key={c.priority_rank} className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[11px] font-semibold text-white">{c.priority_rank}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{c.drug_name} <span className="font-normal text-muted-foreground">· {usd(c.transfer_value_usd)}</span></div>
                    <div className="text-xs text-muted-foreground">
                      {c.from_clinic_name} <ArrowRight className="inline size-3" /> <span className="text-foreground font-medium">{c.to_clinic_name}</span> · {c.transfer_units} units · lot {c.lot_number}
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <DaysPill days={c.days_left} suffix=" days left" />
                      {c.transfer_id ? (
                        <span className="text-xs text-muted-foreground">{c.transfer_id} · <StatusPill status={c.transfer_status ?? 'requested'} /></span>
                      ) : (
                        <Btn size="sm" onClick={() => openFromCandidate(c)} disabled={!canWrite}>Request transfer</Btn>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <TransferModal draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}

function FilterChips({ label, options, selected, onToggle, onClear }: { label: string; options: Array<[string, string]>; selected: string[]; onToggle: (v: string) => void; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-12 text-xs font-medium text-muted-foreground">{label}</span>
      <button onClick={onClear} className={`rounded-full px-2.5 py-0.5 text-xs border ${selected.length === 0 ? 'bg-[var(--primary)] text-white border-[var(--primary)]' : 'border-border bg-card'}`}>All</button>
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onToggle(v)} className={`rounded-full px-2.5 py-0.5 text-xs border ${selected.includes(v) ? 'bg-[var(--primary)] text-white border-[var(--primary)]' : 'border-border bg-card hover:border-[var(--primary-light)]'}`}>
          {l}
        </button>
      ))}
    </div>
  );
}
