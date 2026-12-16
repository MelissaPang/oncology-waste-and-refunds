/**
 * Transfer request modal — opened from Expiring Soon (row action / "Move these
 * first") and from the Transfers page. Destination dropdown is sorted by that
 * drug's weekly usage at each clinic; units ≤ on hand; cold-chain checkbox for
 * biologics (SOP PHM-121). Submit → transfer request `requested` in Lakebase.
 */
import { useEffect, useState } from 'react';
import { Snowflake } from 'lucide-react';
import { apiSend, useApi, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import { Btn, ErrorBox, Field, Modal, inputCls, usd } from '@/shared/ui';

export type TransferDraft = {
  lot_record_id: string;
  ndc: string;
  drug_name: string;
  lot_number: string | null;
  from_clinic_id: string;
  from_clinic_name: string;
  quantity_on_hand: number;
  unit_cost_usd: number;
  expiration_date: string | null;
  days_left: number | null;
  drug_form: string | null;
  suggested_clinic_id: string | null;
  suggested_units: number | null;
};

export function TransferModal({ draft, onClose }: { draft: TransferDraft | null; onClose: () => void }) {
  const { canWrite } = useRole();
  const dest = useApi<Array<{ clinic_id: string; clinic_name: string; avg_weekly_usage: number }>>(
    draft ? `/api/transfers/destinations${qs({ ndc: draft.ndc, exclude: draft.from_clinic_id })}` : null,
  );
  const [to, setTo] = useState('');
  const [units, setUnits] = useState(1);
  const [cold, setCold] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setTo(draft.suggested_clinic_id ?? '');
    setUnits(Math.max(1, Math.min(draft.quantity_on_hand, draft.suggested_units ?? draft.quantity_on_hand)));
    setCold(draft.drug_form === 'infusion');
    setError(null);
    setDone(null);
  }, [draft]);

  useEffect(() => {
    if (draft && !to && dest.data?.length) setTo(dest.data[0].clinic_id);
  }, [dest.data, draft, to]);

  if (!draft) return null;

  async function submit() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiSend<{ transfer_id: string; to_clinic: string }>('POST', '/api/transfers', {
        lot_record_id: draft.lot_record_id,
        to_clinic_id: to,
        quantity: units,
        cold_chain: cold,
      });
      setDone(`${r.transfer_id} requested → ${r.to_clinic}. Network ops will approve and ship.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Transfer to another clinic">
      <div className="space-y-3">
        <div className="rounded-lg bg-muted px-3 py-2 text-sm">
          <div className="font-semibold">{draft.drug_name} · lot {draft.lot_number ?? '—'}</div>
          <div className="text-xs text-muted-foreground">
            From {draft.from_clinic_name} · {draft.quantity_on_hand} on hand · expires {draft.expiration_date}
            {draft.days_left !== null ? ` (${draft.days_left} days)` : ''}
          </div>
        </div>
        <Field label="Destination clinic (sorted by weekly usage of this drug)">
          <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} disabled={!canWrite || !!done}>
            {(dest.data ?? []).map((c) => (
              <option key={c.clinic_id} value={c.clinic_id}>
                {c.clinic_name} — {c.avg_weekly_usage.toFixed(1)} units/week{c.clinic_id === draft.suggested_clinic_id ? ' · suggested' : ''}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Units (≤ ${draft.quantity_on_hand})`}>
            <input
              type="number"
              min={1}
              max={draft.quantity_on_hand}
              className={inputCls}
              value={units}
              onChange={(e) => setUnits(Math.max(1, Math.min(draft.quantity_on_hand, Number(e.target.value) || 1)))}
              disabled={!canWrite || !!done}
            />
          </Field>
          <Field label="Value moved">
            <div className="py-1.5 text-sm font-semibold">{usd(units * draft.unit_cost_usd)}</div>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cold} onChange={(e) => setCold(e.target.checked)} disabled={!canWrite || !!done} />
          <Snowflake className="size-4 text-[var(--primary-light)]" /> Cold-chain shipment (biologics · SOP PHM-121)
        </label>
        {error && <ErrorBox error={error} />}
        {done && <div className="rounded-md bg-[var(--success-subtle)] px-3 py-2 text-sm text-[var(--success-subtle-foreground)]">{done}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="outline" onClick={onClose}>{done ? 'Close' : 'Cancel'}</Btn>
          {!done && (
            <Btn onClick={submit} disabled={busy || !to || !canWrite} title={canWrite ? undefined : 'Read-only role'}>
              {busy ? 'Requesting…' : 'Request transfer'}
            </Btn>
          )}
        </div>
      </div>
    </Modal>
  );
}
