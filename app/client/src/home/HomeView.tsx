/**
 * Home — Maya Patel's Monday morning.
 *
 * Story copy (hero, headline, situation, goal, starter questions, featured
 * action) is hardcoded below; the KPI strip and "Today's actions" are live
 * from Lakebase (`/api/summary`) and tick when the assistant or a form writes
 * (dataMutated → refetch → pulse).
 */
import { useNavigate } from 'react-router';
import { AlertTriangle, ArrowRight, CalendarClock, ClipboardCheck, MessageCircleQuestion, Sparkles, Bot, User } from 'lucide-react';
import { dockController } from '@/chat/dockController';
import { AgentLoopFlow } from '@/architecture/AgentLoopFlow';
import { useApi, qs } from '@/lib/pharmacy';
import { useRole } from '@/lib/role';
import type { ActivityEvent, HomeSummary } from '@/shared/types';
import { Card, ErrorBox, KpiCard, actionLabel, fmtDateTime, usdK } from '@/shared/ui';

// ── Narrative ───────────────────────────────────────────────────────────────
const HERO = {
  name: 'Maya Patel',
  role: 'Pharmacy Operations Manager',
  org: 'Horizon Community Oncology Network · 12 clinics',
};

const STORY = {
  headline: 'Vantage refund recovery fell to 0% after its Sep 1 policy change — and $550K of stock expires in 90 days.',
  situation:
    'Wastage spiked to ~$269K in November (≈3× the ~$90K baseline) at Riverside and Lakeview, which log expired drugs ~23 days late. Vantage’s Returns & Credit Policy rev. 4 cut the claim window to 30 days after expiration — so those late logs land outside the window and get denied.',
  goal: 'Log waste at discovery, file every claim inside the window, move near-expiry stock first.',
};

const STARTER_QUESTIONS = [
  'Why are so many Vantage claims being denied?',
  'Which near-expiry drugs should we transfer first?',
  'Which wastage logs will miss a supplier filing window this week?',
];

const FEATURED_ACTION_PROMPT = 'Which wastage logs will miss a supplier filing window this week?';

export function HomeView() {
  const navigate = useNavigate();
  const { scopeClinic, role } = useRole();
  const summary = useApi<HomeSummary>(`/api/summary${qs({ clinic: scopeClinic })}`);
  const activity = useApi<ActivityEvent[]>('/api/activity/recent?limit=12');
  const s = summary.data;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-[var(--primary)] text-white px-6 py-6 sm:px-8 sm:py-7 shadow-md">
        <div
          aria-hidden
          className="absolute -right-24 -top-24 size-80 rounded-full opacity-20"
          style={{ background: 'radial-gradient(circle, var(--brand-4) 0%, transparent 70%)' }}
        />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] items-start">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-white/15 font-semibold">MP</div>
              <div>
                <div className="text-sm font-semibold">{HERO.name} · {HERO.role}</div>
                <div className="text-xs text-white/70">{HERO.org}</div>
              </div>
            </div>
            <h1 className="mt-4 font-[family-name:var(--font-display)] text-2xl sm:text-[28px] font-semibold leading-tight max-w-3xl">
              {STORY.headline}
            </h1>
            <p className="mt-3 text-sm text-white/80 max-w-3xl leading-relaxed">{STORY.situation}</p>
            <p className="mt-2 text-sm max-w-3xl">
              <span className="font-semibold text-[var(--brand-4)]">Goal · </span>
              {STORY.goal}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 text-xs text-white/80 lg:w-64">
            <div className="font-semibold text-white mb-1">Replaces</div>
            SharePoint lists + five spreadsheets for wastage logs, claims and transfers — one governed system on Databricks.
          </div>
        </div>
      </section>

      {/* KPI strip */}
      {summary.error && <ErrorBox error={summary.error} onRetry={summary.reload} />}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <KpiCard label="Expiring ≤ 30 days" value={usdK(s?.expiring30_usd)} sub={s ? `${s.expiring30_lots} lots on the shelf` : '…'} tone="danger" onClick={() => navigate('/expiring')} />
        <KpiCard label="Logs pending review" value={s ? String(s.pending_review) : '—'} sub={s ? `${s.incomplete} incomplete` : '…'} tone="warning" onClick={() => navigate('/wastage-review')} />
        <KpiCard label="Open claims" value={usdK(s?.open_claims_usd)} sub={s ? `${s.open_claims} Draft · Submitted · Approved` : '…'} tone="primary" onClick={() => navigate('/claims')} />
        <KpiCard label="Credited (12 mo)" value={usdK(s?.credited_12mo_usd)} sub="supplier credits received" tone="success" onClick={() => navigate('/claims?status=Credited')} />
        <KpiCard
          label="Claims at risk (≤ 7 d)"
          value={s ? String(s.at_risk_logs) : '—'}
          sub={s ? `${usdK(s.at_risk_usd)} — filing window closes this week` : '…'}
          tone={s && s.at_risk_logs > 0 ? 'danger' : 'success'}
          onClick={() => dockController.openAndSend(FEATURED_ACTION_PROMPT)}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6 min-w-0">
          {/* Today's actions */}
          <Card title="Today’s actions" right={<span className="text-xs text-muted-foreground">as of {s?.demo_today ?? '2026-12-16'}</span>}>
            <div className="grid gap-3 sm:grid-cols-3">
              <ActionTile
                icon={<AlertTriangle className="size-4" />}
                tone="danger"
                title={s ? `${s.at_risk_logs} claims at risk` : 'Claims at risk'}
                body={s ? `${usdK(s.at_risk_usd)} of credit whose supplier filing window closes in ≤ 7 days.` : 'Loading…'}
                cta="Recover with the assistant"
                onClick={() => dockController.openAndSend(FEATURED_ACTION_PROMPT)}
              />
              <ActionTile
                icon={<ClipboardCheck className="size-4" />}
                tone="warning"
                title={s ? `${s.pending_review} logs pending review` : 'Logs pending review'}
                body="Approve or reject wastage logs; draft claims for the claimable ones."
                cta="Open Wastage Review"
                onClick={() => navigate('/wastage-review')}
              />
              <ActionTile
                icon={<CalendarClock className="size-4" />}
                tone="primary"
                title={s ? `${s.expiring30_lots} lots expire ≤ 30 d` : 'Lots expiring'}
                body={s ? `${usdK(s.expiring30_usd)} on the shelf — move surplus to clinics with demand.` : 'Loading…'}
                cta="Open Expiring Soon"
                onClick={() => navigate('/expiring')}
              />
            </div>
          </Card>

          {/* Featured action */}
          <button
            onClick={() => dockController.openAndSend(FEATURED_ACTION_PROMPT)}
            className="w-full text-left rounded-xl border border-[var(--accent)]/50 bg-[var(--warning-subtle)] px-5 py-4 hover:shadow-md transition-all group"
          >
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--warning-subtle-foreground)]">
              <Sparkles className="size-3.5" /> Featured action
            </div>
            <div className="mt-1 text-lg font-semibold">Recover this week’s at-risk credits</div>
            <div className="text-sm text-muted-foreground mt-1">
              The assistant finds every claimable log whose filing deadline lands this week, drafts the claims by supplier,
              <span className="font-medium text-foreground"> stops for your approval</span>, then submits them to Lakebase and emails each supplier.
            </div>
            <div className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[var(--primary)]">
              Start <ArrowRight className="size-4 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>

          {/* Starter chips */}
          <Card title={<span className="inline-flex items-center gap-1.5"><MessageCircleQuestion className="size-4" /> Ask the assistant</span>}>
            <div className="flex flex-wrap gap-2">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => dockController.openAndSend(q)}
                  className="rounded-full border border-border bg-background px-3 py-1.5 text-sm hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Answers come from the Horizon Genie agent — the gold tables plus the supplier returns & credit policy PDFs, with citations.
            </p>
          </Card>

          <AgentLoopFlow />
        </div>

        {/* Activity feed */}
        <Card title="Recent activity" right={<span className="text-xs text-muted-foreground">Lakebase audit trail · {role}</span>} flush>
          {activity.error && <div className="p-4"><ErrorBox error={activity.error} onRetry={activity.reload} /></div>}
          {activity.data && activity.data.length === 0 && (
            <div className="px-4 py-8 text-sm text-muted-foreground text-center">
              No changes yet today. Log a waste event, approve a log, or ask the assistant to recover at-risk credits — every write lands here.
            </div>
          )}
          <ul className="divide-y divide-border">
            {(activity.data ?? []).map((e, i) => (
              <li key={`${e.entity_id}-${e.at}-${i}`} className="px-4 py-2.5 flex gap-3">
                <div className="mt-0.5">
                  {e.tool ? <Bot className="size-4 text-[var(--primary)]" /> : <User className="size-4 text-muted-foreground" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm">
                    <span className="font-medium">{actionLabel(e.action)}</span>{' '}
                    <span className="text-muted-foreground">· {e.entity.replace('_', ' ')} {e.entity_id}</span>
                  </div>
                  {e.notes && <div className="text-xs text-muted-foreground truncate">{e.notes}</div>}
                  <div className="text-[11px] text-muted-foreground">
                    {fmtDateTime(e.at)} · {e.by}
                    {e.role ? ` (${e.role})` : ''}
                    {e.tool ? ` · via ${e.tool}` : ''}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function ActionTile({ icon, title, body, cta, onClick, tone }: { icon: React.ReactNode; title: string; body: string; cta: string; onClick: () => void; tone: 'danger' | 'warning' | 'primary' }) {
  const toneCls = {
    danger: 'text-[var(--destructive)] bg-[var(--danger-subtle)]',
    warning: 'text-[var(--warning-subtle-foreground)] bg-[var(--warning-subtle)]',
    primary: 'text-[var(--primary)] bg-[var(--info-subtle)]',
  }[tone];
  return (
    <button onClick={onClick} className="text-left rounded-lg border border-border p-3 hover:border-[var(--primary-light)] hover:shadow-sm transition-all flex flex-col">
      <span className={`inline-flex size-7 items-center justify-center rounded-md ${toneCls}`}>{icon}</span>
      <span className="mt-2 text-sm font-semibold">{title}</span>
      <span className="text-xs text-muted-foreground mt-0.5 flex-1">{body}</span>
      <span className="mt-2 text-xs font-medium text-[var(--primary)] inline-flex items-center gap-1">
        {cta} <ArrowRight className="size-3" />
      </span>
    </button>
  );
}
