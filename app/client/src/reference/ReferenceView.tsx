/**
 * Reference Data (admin) — drugs, clinics, suppliers, refund policies.
 * Inline edit of drug unit cost and policy filing window (admin role only),
 * audited in Lakebase.
 */
import { useState } from 'react';
import { FileText, Pencil } from 'lucide-react';
import { apiSend, useApi } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import type { ReferenceData } from '@/shared/types';
import { Btn, Card, ErrorBox, Loading, PageHeader, inputCls, usd2 } from '@/shared/ui';

type Tab = 'drugs' | 'clinics' | 'suppliers' | 'policies';

export function ReferenceView() {
  const { role } = useRole();
  const isAdmin = role === 'admin';
  const { data, error, loading, reload } = useApi<ReferenceData>('/api/reference');
  const [tab, setTab] = useState<Tab>('drugs');
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);

  async function save(kind: 'drug' | 'policy', id: string) {
    setSaveError(null);
    try {
      if (kind === 'drug') await apiSend('PATCH', `/api/reference/drugs/${encodeURIComponent(id)}`, { unit_cost_usd: Number(value) });
      else await apiSend('PATCH', `/api/reference/policies/${encodeURIComponent(id)}`, { filing_window_days: Number(value) });
      setEditing(null);
    } catch (e) {
      setSaveError((e as Error).message);
    }
  }

  const tabs: Array<[Tab, string, number]> = [
    ['drugs', 'Drugs', data?.drugs.length ?? 0],
    ['clinics', 'Clinics', data?.clinics.length ?? 0],
    ['suppliers', 'Suppliers', data?.suppliers.length ?? 0],
    ['policies', 'Refund policies', data?.policies.length ?? 0],
  ];

  const editCell = (kind: 'drug' | 'policy', id: string, display: string, current: number) =>
    editing === `${kind}:${id}` ? (
      <span className="inline-flex gap-1">
        <input type="number" className={`${inputCls} w-28`} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        <Btn size="sm" onClick={() => save(kind, id)}>Save</Btn>
        <Btn size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Btn>
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5">
        {display}
        {isAdmin && (
          <button onClick={() => { setEditing(`${kind}:${id}`); setValue(String(current)); }} className="text-muted-foreground hover:text-[var(--primary)]" title="Edit (audited)">
            <Pencil className="size-3.5" />
          </button>
        )}
      </span>
    );

  return (
    <div className="mx-auto max-w-[1300px] px-4 sm:px-6 py-6">
      <PageHeader
        eyebrow="Admin"
        title="Reference Data"
        subtitle={isAdmin ? 'Edit unit cost and policy filing windows — every change is audited.' : 'Read-only — switch to the Admin role to edit unit cost and policy windows.'}
      />
      {(error || saveError) && <ErrorBox error={(error || saveError)!} onRetry={reload} />}
      <div className="mb-4 inline-flex rounded-lg border border-border bg-card p-0.5">
        {tabs.map(([t, l, n]) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1 text-sm rounded-md ${tab === t ? 'bg-[var(--primary)] text-white' : 'text-muted-foreground hover:text-foreground'}`}>
            {l} <span className="opacity-70">{n}</span>
          </button>
        ))}
      </div>

      {loading && !data ? (
        <Loading />
      ) : data ? (
        <Card flush>
          <div className="overflow-x-auto">
            {tab === 'drugs' && (
              <Table head={['NDC', 'Brand', 'Generic', 'Form', 'Package', 'Unit cost', 'Primary supplier', 'Class']}>
                {data.drugs.map((d) => (
                  <tr key={d.ndc} className="border-b border-border/60">
                    <td className="px-3 py-2 font-mono text-xs">{d.ndc}</td>
                    <td className="px-3 py-2 font-medium">{d.drug_name}</td>
                    <td className="px-3 py-2">{d.generic_name}</td>
                    <td className="px-3 py-2">{d.drug_form}</td>
                    <td className="px-3 py-2 text-xs">{d.package_description}</td>
                    <td className="px-3 py-2 tabular-nums">{editCell('drug', d.ndc, usd2(d.unit_cost_usd), d.unit_cost_usd)}</td>
                    <td className="px-3 py-2">{d.supplier_name}</td>
                    <td className="px-3 py-2 text-xs">{d.therapeutic_class}</td>
                  </tr>
                ))}
              </Table>
            )}
            {tab === 'clinics' && (
              <Table head={['Clinic', 'Name', 'City', 'State', 'Region']}>
                {data.clinics.map((c) => (
                  <tr key={c.clinic_id} className="border-b border-border/60">
                    <td className="px-3 py-2 font-mono text-xs">{c.clinic_id}</td>
                    <td className="px-3 py-2 font-medium">{c.clinic_name}</td>
                    <td className="px-3 py-2">{c.city}</td>
                    <td className="px-3 py-2">{c.state}</td>
                    <td className="px-3 py-2">{c.region}</td>
                  </tr>
                ))}
              </Table>
            )}
            {tab === 'suppliers' && (
              <Table head={['Supplier', 'Name', 'Type', 'Claims contact']}>
                {data.suppliers.map((s) => (
                  <tr key={s.supplier_id} className="border-b border-border/60">
                    <td className="px-3 py-2 font-mono text-xs">{s.supplier_id}</td>
                    <td className="px-3 py-2 font-medium">{s.supplier_name}</td>
                    <td className="px-3 py-2">{s.supplier_type}</td>
                    <td className="px-3 py-2">{s.claims_contact}</td>
                  </tr>
                ))}
              </Table>
            )}
            {tab === 'policies' && (
              <Table head={['Supplier', 'Policy', 'Rev.', 'Effective', 'Ends', 'Filing window', 'Credit %', 'Partial vial', 'Damaged', 'Recall %', 'Document']}>
                {data.policies.map((p) => (
                  <tr key={p.policy_id} className={`border-b border-border/60 ${p.is_current ? '' : 'opacity-60'}`}>
                    <td className="px-3 py-2">{p.supplier_name}</td>
                    <td className="px-3 py-2 font-mono text-xs">{p.policy_id}{!p.is_current && <span className="ml-1 text-[10px]">(superseded)</span>}</td>
                    <td className="px-3 py-2">{p.revision}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{p.effective_date}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{p.end_date ?? '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{editCell('policy', p.policy_id, `${p.filing_window_days} days`, p.filing_window_days)}</td>
                    <td className="px-3 py-2 tabular-nums">{p.credit_pct_unopened_expired}%</td>
                    <td className="px-3 py-2">{p.partial_vial_creditable ? `yes (${p.partial_vial_credit_pct}%)` : <span className="text-[var(--destructive)]">no</span>}</td>
                    <td className="px-3 py-2">{p.damaged_creditable ? 'yes' : 'no'}</td>
                    <td className="px-3 py-2 tabular-nums">{p.recall_credit_pct}%</td>
                    <td className="px-3 py-2 text-xs"><span className="inline-flex items-center gap-1"><FileText className="size-3.5 text-muted-foreground" />{p.policy_document}</span></td>
                  </tr>
                ))}
              </Table>
            )}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
          {head.map((h) => <th key={h} className="px-3 py-2 whitespace-nowrap">{h}</th>)}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}
