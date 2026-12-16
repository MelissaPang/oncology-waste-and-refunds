/**
 * Shared presentational pieces for the Horizon pharmacy screens: money/date
 * formatters, KPI cards (pulse when the value changes after an agent or UI
 * write), status pills, drawer + modal shells, audit timeline.
 * Colors come from index.css tokens only.
 */
import { useEffect, type ReactNode } from 'react';
import { Bot, Mail, User, X } from 'lucide-react';
import { usePulseOnChange } from '@/lib/usePulseOnChange';
import type { AuditEntry, EmailEntry } from './types';

// ── formatters ──────────────────────────────────────────────────────────────
export const usd = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : '$' + Math.round(Number(n)).toLocaleString('en-US');
export const usd2 = (n: number | null | undefined) =>
  n === null || n === undefined
    ? '—'
    : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usdK = (n: number | null | undefined) => {
  if (n === null || n === undefined) return '—';
  const v = Number(n);
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${Math.round(v / 1_000)}K`;
  return `$${Math.round(v)}`;
};
export const pct = (r: number | null | undefined) => (r === null || r === undefined ? '—' : `${Math.round(r * 100)}%`);
export const fmtDate = (d: string | null | undefined) => {
  if (!d) return '—';
  const dt = new Date(d.length <= 10 ? `${d}T00:00:00Z` : d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};
export const fmtDateTime = (d: string) =>
  new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const reasonLabel = (r: string) =>
  ({ expired: 'Expired', damaged: 'Damaged', partial_vial_waste: 'Partial-vial waste', recall: 'Recall' })[r] ?? r;
export const sourceLabel = (s: string | null) =>
  s
    ? ({ sharepoint_list: 'SharePoint list', spreadsheet: 'Spreadsheet', pharmacy_system: 'Pharmacy system', horizon_app: 'Horizon app' })[s] ?? s
    : '—';

// ── layout ──────────────────────────────────────────────────────────────────
export function PageHeader({ eyebrow, title, subtitle, right }: { eyebrow?: string; title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        {eyebrow && <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--primary-light)]">{eyebrow}</div>}
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground mt-1 max-w-3xl">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Card({ title, right, children, className, flush }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`rounded-xl border border-border bg-card shadow-sm overflow-hidden min-w-0 ${className ?? ''}`}>
      {title && (
        <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          {right}
        </div>
      )}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

type Tone = 'default' | 'danger' | 'warning' | 'success' | 'primary';
const TONE_TEXT: Record<Tone, string> = {
  default: 'text-foreground',
  danger: 'text-[var(--destructive)]',
  warning: 'text-[var(--severity-warning)]',
  success: 'text-[var(--success)]',
  primary: 'text-[var(--primary)]',
};

export function KpiCard({ label, value, sub, tone = 'default', onClick, active }: { label: string; value: string; sub?: ReactNode; tone?: Tone; onClick?: () => void; active?: boolean }) {
  const pulse = usePulseOnChange(value);
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`text-left rounded-xl border bg-card px-4 py-3 shadow-sm transition-all min-w-0 ${active ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]' : 'border-border'} ${onClick ? 'hover:border-[var(--primary-light)]' : ''} ${pulse ? 'animate-pulse-ring' : ''}`}
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground truncate">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${TONE_TEXT[tone]}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-0.5">{sub}</div>}
    </Tag>
  );
}

// ── pills ───────────────────────────────────────────────────────────────────
const PILL: Record<string, string> = {
  pending_review: 'bg-[var(--warning-subtle)] text-[var(--warning-subtle-foreground)]',
  approved: 'bg-[var(--success-subtle)] text-[var(--success-subtle-foreground)]',
  rejected: 'bg-muted text-muted-foreground',
  Draft: 'bg-muted text-foreground',
  Submitted: 'bg-[var(--info-subtle)] text-[var(--info-subtle-foreground)]',
  Approved: 'bg-[var(--warning-subtle)] text-[var(--warning-subtle-foreground)]',
  Credited: 'bg-[var(--success-subtle)] text-[var(--success-subtle-foreground)]',
  Denied: 'bg-[var(--danger-subtle)] text-[var(--danger-subtle-foreground)]',
  'No claim': 'bg-muted text-muted-foreground',
  requested: 'bg-[var(--warning-subtle)] text-[var(--warning-subtle-foreground)]',
  in_transit: 'bg-[var(--info-subtle)] text-[var(--info-subtle-foreground)]',
  received: 'bg-[var(--success-subtle)] text-[var(--success-subtle-foreground)]',
  cancelled: 'bg-muted text-muted-foreground',
};
const PILL_LABEL: Record<string, string> = {
  pending_review: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  requested: 'Requested',
  in_transit: 'In transit',
  received: 'Received',
  cancelled: 'Cancelled',
};
export function StatusPill({ status, pulse }: { status: string; pulse?: boolean }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${PILL[status] ?? 'bg-muted text-foreground'} ${pulse ? 'animate-pulse-ring' : ''}`}>
      {PILL_LABEL[status] ?? status}
    </span>
  );
}

/** Days-left pill: red ≤ 30 (or ≤ redAt), amber ≤ 60, neutral beyond. */
export function DaysPill({ days, redAt = 30, amberAt = 60, suffix = 'd' }: { days: number | null; redAt?: number; amberAt?: number; suffix?: string }) {
  if (days === null || days === undefined) return <span className="text-muted-foreground">—</span>;
  const cls =
    days <= redAt
      ? 'bg-[var(--danger-subtle)] text-[var(--danger-subtle-foreground)]'
      : days <= amberAt
        ? 'bg-[var(--warning-subtle)] text-[var(--warning-subtle-foreground)]'
        : 'bg-muted text-muted-foreground';
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${cls}`}>{days}{suffix}</span>;
}

// ── states ──────────────────────────────────────────────────────────────────
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="py-10 text-center text-sm text-muted-foreground">{label}</div>;
}
export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-[var(--destructive)]/40 bg-[var(--danger-subtle)] px-4 py-3 text-sm text-[var(--danger-subtle-foreground)] flex items-center justify-between gap-3">
      <span className="min-w-0 break-words">{error}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 rounded-md border border-current px-2 py-0.5 text-xs">
          Retry
        </button>
      )}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-8 text-center text-sm text-muted-foreground">{children}</div>;
}

// ── overlays ────────────────────────────────────────────────────────────────
function useEsc(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
}

export function Drawer({ open, onClose, title, subtitle, children }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-[var(--overlay)]" onClick={onClose} />
      <aside className="relative h-full w-full max-w-xl bg-card shadow-2xl flex flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="text-base font-semibold truncate">{title}</div>
            {subtitle && <div className="text-xs text-muted-foreground mt-0.5">{subtitle}</div>}
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">{children}</div>
      </aside>
    </div>
  );
}

export function Modal({ open, onClose, title, children, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string }) {
  useEsc(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[var(--overlay)]" onClick={onClose} />
      <div className={`relative w-full ${width} rounded-xl bg-card shadow-2xl`}>
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="text-base font-semibold">{title}</div>
          <button onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60';

export function Btn({
  children, onClick, disabled, variant = 'primary', title, type = 'button', size = 'md',
}: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: 'primary' | 'outline' | 'danger' | 'success' | 'ghost';
  title?: string; type?: 'button' | 'submit'; size?: 'sm' | 'md';
}) {
  const v = {
    primary: 'bg-[var(--primary)] text-[var(--primary-foreground)] hover:brightness-110',
    outline: 'border border-border bg-card hover:border-[var(--primary-light)]',
    danger: 'bg-[var(--destructive)] text-[var(--destructive-foreground)] hover:brightness-110',
    success: 'bg-[var(--success)] text-[var(--success-foreground)] hover:brightness-110',
    ghost: 'hover:bg-muted text-[var(--primary)]',
  }[variant];
  const s = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm';
  return (
    <button type={type} title={title} onClick={onClick} disabled={disabled} className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed ${v} ${s}`}>
      {children}
    </button>
  );
}

// ── audit timeline ──────────────────────────────────────────────────────────
const ACTION_LABEL: Record<string, string> = {
  logged: 'Logged',
  approved: 'Approved',
  rejected: 'Rejected',
  claim_created: 'Claim created',
  claim_drafted: 'Claim drafted',
  claim_submitted: 'Claim submitted',
  submitted: 'Submitted to supplier',
  supplier_approved: 'Approved by supplier',
  credited: 'Credited',
  denied: 'Denied',
  email_sent: 'Email sent to supplier',
  transfer_requested: 'Transfer requested',
  approved_shipped: 'Approved & shipped',
  received: 'Received',
  cancelled: 'Cancelled',
  unit_cost_updated: 'Unit cost updated',
  filing_window_updated: 'Filing window updated',
};
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? a.replace(/_/g, ' ');

export function AuditTimeline({ entries, emails }: { entries: AuditEntry[]; emails?: EmailEntry[] }) {
  const items: Array<{ at: string; kind: 'audit' | 'email'; a?: AuditEntry; e?: EmailEntry }> = [
    ...entries.map((a) => ({ at: a.at, kind: 'audit' as const, a })),
    ...(emails ?? []).map((e) => ({ at: e.at, kind: 'email' as const, e })),
  ].sort((x, y) => (x.at < y.at ? 1 : -1));
  if (!items.length) return <Empty>No activity yet.</Empty>;
  return (
    <ol className="relative border-l border-border ml-2 space-y-3">
      {items.map((it, i) => (
        <li key={i} className="ml-4">
          <span className="absolute -left-[7px] mt-1 size-3 rounded-full border-2 border-card bg-[var(--primary-light)]" />
          {it.kind === 'audit' && it.a ? (
            <div>
              <div className="text-sm font-medium flex items-center gap-1.5">
                {it.a.tool && it.a.tool !== 'delta_sync' ? <Bot className="size-3.5 text-[var(--primary)]" /> : <User className="size-3.5 text-muted-foreground" />}
                {actionLabel(it.a.action)}
                {it.a.tool && it.a.tool !== 'delta_sync' && (
                  <span className="rounded bg-[var(--info-subtle)] px-1.5 text-[10px] text-[var(--info-subtle-foreground)]">assistant · {it.a.tool}</span>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {fmtDateTime(it.a.at)} · {it.a.by}
                {it.a.role ? ` (${it.a.role})` : ''}
                {it.a.tool === 'delta_sync' ? ' · imported history' : ''}
              </div>
              {it.a.notes && <div className="text-xs mt-0.5">{it.a.notes}</div>}
            </div>
          ) : it.e ? (
            <div>
              <div className="text-sm font-medium flex items-center gap-1.5">
                <Mail className="size-3.5 text-[var(--primary)]" /> {it.e.subject}
              </div>
              <div className="text-xs text-muted-foreground">
                {fmtDateTime(it.e.at)} · to {it.e.to}
              </div>
              <pre className="mt-1 whitespace-pre-wrap rounded-md bg-muted p-2 text-[11px] font-[family-name:var(--font-sans)]">{it.e.body}</pre>
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function DetailGrid({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{k}</dt>
          <dd className="truncate">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
