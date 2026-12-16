/**
 * Analytics — finance / leadership (read-only).
 *
 * Two live warehouse charts over the Delta gold tables (SQL in
 * config/queries/, served by /api/charts/<key> with :catalog/:schema bound
 * from config — see server/routes/charts.ts) above the embedded AI/BI
 * dashboard "Horizon Oncology Drug Waste & Refunds" (config.dashboardId).
 */
import { useEffect, useState } from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { BarChart } from '@databricks/appkit-ui/react';
import { fetchWarehouse, useSession, type Warehouse } from '@/lib/api';
import { BRAND_PALETTE } from '@/lib/brand';
import { RtPitch } from '@/architecture/RtPitch';

function useChartData<T = Record<string, unknown>>(key: string): {
  data: T[] | null;
  error: string | null;
  isLoading: boolean;
} {
  const [state, setState] = useState<{ data: T[] | null; error: string | null; isLoading: boolean }>({
    data: null,
    error: null,
    isLoading: true,
  });

  useEffect(() => {
    let alive = true;
    setState({ data: null, error: null, isLoading: true });
    fetch(`/api/charts/${key}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
        return body.data as T[];
      })
      .then((data) => alive && setState({ data, error: null, isLoading: false }))
      .catch((e) => alive && setState({ data: null, error: String(e?.message ?? e), isLoading: false }));
    return () => {
      alive = false;
    };
  }, [key]);

  return state;
}

export function AnalyticsView() {
  const [warehouse, setWarehouse] = useState<Warehouse | null>(null);
  const { me, config } = useSession();

  useEffect(() => {
    fetchWarehouse().then(setWarehouse).catch(console.error);
  }, []);

  const workspaceBase = me?.workspaceUrl?.replace(/\/$/, '') ?? '';
  const dashboardId = config?.dashboardId ?? '';
  const embedSrc =
    workspaceBase && dashboardId
      ? `${workspaceBase}/embed/dashboardsv3/${dashboardId}${me?.workspaceId ? `?o=${me.workspaceId}` : ''}`
      : '';
  const standaloneUrl =
    workspaceBase && dashboardId
      ? `${workspaceBase}/dashboardsv3/${dashboardId}/published?isDbOne=true&utm_source=databricks-one${me?.workspaceId ? `&o=${me.workspaceId}` : ''}`
      : '';

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--primary-light)] mb-1">
              Leadership analytics · read-only
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">
              Wastage is up, credits are down — and it’s one supplier.
            </h1>
            <p className="text-sm text-muted-foreground max-w-3xl mt-1">
              Live queries against the SQL warehouse on the governed Delta tables — the same numbers the assistant and
              the Genie agent reason about.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground max-w-xs flex gap-2">
            <Sparkles className="size-4 shrink-0 text-[var(--primary)]" />
            <span>
              Finance and leadership open this same dashboard and the Horizon Genie agent from{' '}
              <span className="font-semibold text-foreground">Genie One</span> — governed by the same Unity Catalog
              permissions.
            </span>
          </div>
        </div>

        <RtPitch warehouse={warehouse?.name ? { name: warehouse.name, state: warehouse.state ?? null } : null} latencyMs={null} />

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <ChartCard title="Monthly wastage $ by supplier" scope="Last 12 months · Vantage in red" className="lg:col-span-3 min-w-0">
            <ChartData chartKey="monthly_wastage_by_supplier" height={300}>
              {(rows) => (
                <BarChart
                  data={rows}
                  xKey="month"
                  yKey={['vantage', 'meridian', 'oncosource', 'keystone', 'northstar']}
                  stacked
                  colors={[BRAND_PALETTE[4], BRAND_PALETTE[0], BRAND_PALETTE[1], BRAND_PALETTE[2], BRAND_PALETTE[3]]}
                  height={300}
                  showLegend
                />
              )}
            </ChartData>
          </ChartCard>

          <ChartCard title="Refund recovery rate, before vs since Sep 1" scope="credited ÷ (credited + denied + missed) · %" className="lg:col-span-2 min-w-0">
            <ChartData chartKey="recovery_by_supplier" height={300}>
              {(rows) => (
                <div>
                  <BarChart
                    data={rows.map((r) => ({ ...r, supplier: String(r.supplier_name).split(' ')[0] }))}
                    xKey="supplier"
                    yKey={['before_sep_pct', 'since_sep_pct']}
                    colors={[BRAND_PALETTE[1], BRAND_PALETTE[4]]}
                    height={260}
                    showLegend
                  />
                  <div className="text-xs text-muted-foreground mt-1">
                    {rows
                      .filter((r) => Number(r.since_sep_pct) < 20)
                      .map(
                        (r) =>
                          `${String(r.supplier_name)}: ${String(r.before_sep_pct)}% → ${String(r.since_sep_pct)}% · $${Math.round(Number(r.lost_since_sep_usd) / 1000)}K denied or never claimed since Sep 1`,
                      )
                      .join(' · ')}
                  </div>
                </div>
              )}
            </ChartData>
          </ChartCard>
        </div>

        <ChartCard
          title="AI/BI dashboard · Horizon Oncology Drug Waste & Refunds"
          scope="Expiring Soon · Wastage Log Review · Refund Claims · Leadership Analytics"
          flush
        >
          {embedSrc ? (
            <div className="relative h-[calc(100vh-120px)] min-h-[640px]">
              <iframe
                src={embedSrc}
                className="w-full h-full border-0"
                title="Horizon Oncology Drug Waste & Refunds dashboard"
                allow="clipboard-write"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              />
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-medium shadow-sm hover:border-foreground/30"
              >
                Open in Databricks One <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          ) : (
            <div className="p-6 text-sm text-muted-foreground">Dashboard not configured (set DASHBOARD_ID) or workspace host unknown.</div>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

function ChartCard({ title, scope, className, flush, children }: { title: string; scope?: string; className?: string; flush?: boolean; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl border border-border bg-card overflow-hidden ${className ?? ''}`}>
      <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {scope && <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground text-right">{scope}</span>}
      </div>
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </div>
  );
}

function ChartData({ chartKey, height, children }: { chartKey: string; height: number; children: (rows: Record<string, unknown>[]) => React.ReactNode }) {
  const { data, error, isLoading } = useChartData(chartKey);
  const center = 'flex items-center justify-center text-sm';
  if (error) {
    return (
      <div className={`${center} text-destructive`} style={{ height }}>
        Error loading chart: {error}
      </div>
    );
  }
  if (isLoading || !data) {
    return (
      <div className={`${center} text-muted-foreground`} style={{ height }}>
        Loading…
      </div>
    );
  }
  if (data.length === 0) {
    return (
      <div className={`${center} text-muted-foreground`} style={{ height }}>
        No data.
      </div>
    );
  }
  return <>{children(data)}</>;
}
