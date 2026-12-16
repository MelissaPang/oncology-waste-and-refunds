/**
 * Log Waste — point-of-discovery form (replaces the SharePoint list).
 * As soon as drug + reason + expiration are set, the form previews the
 * supplier, policy revision and filing deadline for THIS event (e.g.
 * "Vantage · claim must be filed within 30 days (rev. 4)") and warns when
 * partial-vial waste isn't creditable. Submit → Lakebase `wastage_logs`.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, ShieldCheck } from 'lucide-react';
import { apiGet, apiSend, useApi, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import { useSession } from '@/lib/api';
import type { CreatedWastage, PolicyDecision, ReferenceData, WastageRow } from '@/shared/types';
import { Btn, Card, DaysPill, Empty, ErrorBox, Field, PageHeader, StatusPill, inputCls, reasonLabel, usd, usd2 } from '@/shared/ui';

const REASONS = [
  ['expired', 'Expired'],
  ['damaged', 'Damaged'],
  ['partial_vial_waste', 'Partial-vial waste'],
  ['recall', 'Recall'],
] as const;

export function LogWasteView() {
  const { role, clinicId, scopeClinic, canWrite } = useRole();
  const { me } = useSession();
  const ref = useApi<ReferenceData>('/api/reference');
  const recent = useApi<WastageRow[]>(`/api/wastage${qs({ mine: '1', limit: 10, clinic: scopeClinic })}`);

  const [clinic, setClinic] = useState(scopeClinic ?? clinicId ?? 'CL-02');
  const [drugQuery, setDrugQuery] = useState('');
  const [ndc, setNdc] = useState('');
  const [lot, setLot] = useState('');
  const [exp, setExp] = useState('2026-12-15');
  const [qty, setQty] = useState('1');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState<string>('expired');
  const [photo, setPhoto] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [lots, setLots] = useState<Array<{ lot_record_id: string; lot_number: string | null; expiration_date: string; quantity_on_hand: number }>>([]);
  const [preview, setPreview] = useState<PolicyDecision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedWastage | null>(null);

  useEffect(() => {
    if (scopeClinic) setClinic(scopeClinic);
  }, [scopeClinic]);

  const drug = ref.data?.drugs.find((d) => d.ndc === ndc) ?? null;
  const matches = useMemo(() => {
    const q = drugQuery.trim().toLowerCase();
    const all = ref.data?.drugs ?? [];
    if (!q) return all;
    return all.filter((d) => `${d.drug_name} ${d.generic_name ?? ''} ${d.ndc}`.toLowerCase().includes(q));
  }, [drugQuery, ref.data]);

  // Prefill unit cost + load the clinic's lots of this drug.
  useEffect(() => {
    if (!drug) return;
    setUnitCost(String(drug.unit_cost_usd));
    apiGet<typeof lots>(`/api/wastage/lots${qs({ clinic, ndc: drug.ndc })}`).then(setLots).catch(() => setLots([]));
  }, [drug?.ndc, clinic]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live policy preview.
  useEffect(() => {
    if (!ndc) {
      setPreview(null);
      return;
    }
    let alive = true;
    apiGet<PolicyDecision>(`/api/wastage/policy-preview${qs({ ndc, reason, expiration_date: exp })}`)
      .then((p) => alive && setPreview(p))
      .catch(() => alive && setPreview(null));
    return () => {
      alive = false;
    };
  }, [ndc, reason, exp]);

  const cost = (Number(qty) || 0) * (Number(unitCost) || 0);
  const photoRequired = reason === 'damaged';

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await apiSend<CreatedWastage>('POST', '/api/wastage', {
        clinic_id: clinic,
        ndc,
        lot_number: lot || null,
        expiration_date: exp,
        quantity: Number(qty),
        unit_cost_usd: unitCost === '' ? null : Number(unitCost),
        reason,
        notes: notes || null,
        photo_filename: photo,
      });
      setCreated(r);
      setLot('');
      setQty('1');
      setNotes('');
      setPhoto(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const clinicName = ref.data?.clinics.find((c) => c.clinic_id === clinic)?.clinic_name ?? clinic;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-6">
      <PageHeader
        eyebrow="Point of discovery"
        title="Log expired / wasted drug"
        subtitle="Log within 2 business days of discovery (SOP PHM-114). The supplier filing deadline is shown before you submit — so the claim can still be filed in time."
      />
      {ref.error && <ErrorBox error={ref.error} onRetry={ref.reload} />}

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Clinic">
              <select className={inputCls} value={clinic} onChange={(e) => setClinic(e.target.value)} disabled={!!scopeClinic}>
                {(ref.data?.clinics ?? []).map((c) => (
                  <option key={c.clinic_id} value={c.clinic_id}>{c.clinic_name} ({c.city}, {c.state})</option>
                ))}
              </select>
            </Field>
            <Field label="Logged by" hint="OBO identity — stamped on the audit trail">
              <input className={inputCls} value={`${me?.userEmail ?? me?.userName ?? '…'} · ${role}`} readOnly disabled />
            </Field>

            <div className="sm:col-span-2">
              <Field label="Drug (NDC) — search brand, generic or NDC">
                <input className={inputCls} placeholder="e.g. Keytruda, pembrolizumab, 00006-3026-02" value={drugQuery} onChange={(e) => setDrugQuery(e.target.value)} />
              </Field>
              <div className="mt-2 max-h-40 overflow-y-auto rounded-md border border-border divide-y divide-border">
                {matches.map((d) => (
                  <button
                    key={d.ndc}
                    onClick={() => { setNdc(d.ndc); setDrugQuery(d.drug_name); }}
                    className={`w-full text-left px-3 py-1.5 text-sm flex justify-between gap-2 ${d.ndc === ndc ? 'bg-[var(--info-subtle)]' : 'hover:bg-muted'}`}
                  >
                    <span><span className="font-medium">{d.drug_name}</span> <span className="text-muted-foreground">· {d.generic_name}</span></span>
                    <span className="text-xs text-muted-foreground font-mono whitespace-nowrap">{d.ndc} · {usd(d.unit_cost_usd)}</span>
                  </button>
                ))}
              </div>
            </div>

            <Field label="Lot number" hint={lots.length ? 'Pick from this clinic’s lots or type a lot number' : 'Free text'}>
              <input className={inputCls} list="lot-options" value={lot} onChange={(e) => {
                setLot(e.target.value);
                const m = lots.find((l) => l.lot_number === e.target.value);
                if (m) setExp(m.expiration_date);
              }} placeholder="e.g. KE6306G" />
              <datalist id="lot-options">
                {lots.map((l) => (
                  <option key={l.lot_record_id} value={l.lot_number ?? ''}>{`exp ${l.expiration_date} · ${l.quantity_on_hand} on hand`}</option>
                ))}
              </datalist>
            </Field>
            <Field label="Expiration date">
              <input type="date" className={inputCls} value={exp} onChange={(e) => setExp(e.target.value)} />
            </Field>
            <Field label="Quantity (decimals allowed for partial vials)">
              <input type="number" step="0.01" min="0" className={inputCls} value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>
            <Field label="Unit cost (prefilled from reference data)">
              <input type="number" step="0.01" min="0" className={inputCls} value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
            </Field>
            <Field label="Reason">
              <div className="flex flex-wrap gap-1.5">
                {REASONS.map(([v, l]) => (
                  <button key={v} onClick={() => setReason(v)} className={`rounded-full border px-3 py-1 text-sm ${reason === v ? 'bg-[var(--primary)] border-[var(--primary)] text-white' : 'border-border bg-card'}`}>{l}</button>
                ))}
              </div>
            </Field>
            <Field label={`Photo${photoRequired ? ' (required for damaged)' : ' (optional)'}`}>
              <label className={`flex items-center gap-2 rounded-md border border-dashed px-3 py-1.5 text-sm ${photoRequired && !photo ? 'border-[var(--destructive)]' : 'border-border'}`}>
                <Camera className="size-4 text-muted-foreground" />
                <span className="truncate">{photo ?? 'Attach photo…'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setPhoto(e.target.files?.[0]?.name ?? null)} />
              </label>
            </Field>
            <div className="sm:col-span-2">
              <Field label="Notes">
                <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Where it was found, what happened…" />
              </Field>
            </div>
          </div>
          {error && <div className="mt-3"><ErrorBox error={error} /></div>}
          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="text-sm">Wastage cost <span className="font-semibold tabular-nums">{usd2(cost)}</span></div>
            <Btn onClick={submit} disabled={busy || !canWrite || !ndc || !(Number(qty) > 0) || (photoRequired && !photo)} title={canWrite ? undefined : 'Read-only role'}>
              {busy ? 'Logging…' : 'Log waste'}
            </Btn>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title={<span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4" /> Supplier & filing deadline</span>}>
            {!preview ? (
              <Empty>Pick a drug to see which supplier policy applies.</Empty>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="font-semibold">{preview.supplier_name}</div>
                <div className="text-muted-foreground">
                  Policy {preview.policy_id} · rev. {preview.revision} · {preview.filing_window_days}-day window
                  {preview.credit_pct ? ` · ${preview.credit_pct}% credit` : ''}
                </div>
                {preview.filing_deadline && (
                  <div className={`rounded-lg px-3 py-2 ${preview.is_claimable ? 'bg-[var(--info-subtle)] text-[var(--info-subtle-foreground)]' : 'bg-muted'}`}>
                    {preview.supplier_name?.split(' ')[0]} · claim must be filed by <span className="font-semibold">{preview.filing_deadline}</span> ({preview.filing_window_days}-day window, rev. {preview.revision})
                    {preview.days_to_deadline !== null && <span className="ml-1"><DaysPill days={preview.days_to_deadline} redAt={7} amberAt={14} suffix=" days left" /></span>}
                  </div>
                )}
                {preview.warning && (
                  <div className="rounded-lg bg-[var(--danger-subtle)] px-3 py-2 text-[var(--danger-subtle-foreground)] flex gap-2">
                    <AlertTriangle className="size-4 shrink-0 mt-0.5" /> {preview.warning}
                  </div>
                )}
                {preview.is_claimable && (
                  <div className="text-xs text-muted-foreground">Expected credit if filed on time: <span className="font-semibold text-foreground">{usd2((cost * preview.credit_pct) / 100)}</span></div>
                )}
              </div>
            )}
          </Card>

          {created && (
            <div className="rounded-xl border border-[var(--success)]/40 bg-[var(--success-subtle)] px-4 py-3 text-sm text-[var(--success-subtle-foreground)]">
              <div className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="size-4" /> {created.wastage_id} logged at {clinicName}</div>
              <div className="mt-1">
                {created.policy.supplier_name} · claim must be filed by {created.policy.filing_deadline} ({created.policy.filing_window_days}-day window, rev. {created.policy.revision}).
              </div>
              {created.policy.warning && <div className="mt-1 font-medium">{created.policy.warning}</div>}
              {created.inventory_adjusted && <div className="mt-1 text-xs">On-hand for lot updated → {created.inventory_adjusted.quantity_on_hand} units.</div>}
              <div className="mt-1 text-xs">Sent to the manager’s Wastage Review queue.</div>
            </div>
          )}

          <Card title="Your recent logs" flush>
            {recent.data && recent.data.length === 0 && <Empty>No logs from this app yet.</Empty>}
            <ul className="divide-y divide-border">
              {(recent.data ?? []).map((w) => (
                <li key={w.wastage_id} className="px-4 py-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{w.drug_name} · {w.quantity}</span>
                    <StatusPill status={w.log_status} />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {w.wastage_id} · {w.clinic_name} · {reasonLabel(w.reason)} · {usd(w.wastage_cost_usd)} · file by {w.filing_deadline ?? '—'}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
