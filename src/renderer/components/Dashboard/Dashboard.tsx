import { useDashboardStore } from '../../stores/dashboardStore'
import { useSessionStore } from '../../stores/sessionStore'

function pname(p: string): string {
  if (!p) return 'Unknown'
  const parts = p.replace(/\/+$/, '').split('/')
  return parts[parts.length - 1] || p
}

function ft(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return String(Math.round(n))
}

function fc(n: number): string { return '$' + n.toFixed(2) }

function TimeRangeSelector() {
  const timeRange = useDashboardStore(s => s.timeRange)
  const setTimeRange = useDashboardStore(s => s.setTimeRange)
  const ranges: Array<{ value: '7d' | '30d' | '90d' | 'all'; label: string }> = [
    { value: '7d', label: '7d' }, { value: '30d', label: '30d' },
    { value: '90d', label: '90d' }, { value: 'all', label: 'All' },
  ]
  return (
    <div className="flex gap-1">
      {ranges.map(r => (
        <button key={r.value} onClick={() => setTimeRange(r.value)}
          className={`text-[11px] px-2 py-0.5 rounded transition-colors ${timeRange === r.value ? 'bg-surface-active text-accent' : 'text-fg-dim hover:text-fg-muted'}`}>
          {r.label}
        </button>
      ))}
    </div>
  )
}

function Card({ title, children, extra }: { title: string; children: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-semibold text-fg">{title}</h3>
        {extra}
      </div>
      {children}
    </div>
  )
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="text-[10px] uppercase tracking-wider text-fg-dim mb-1">{label}</div>
      <div className="text-2xl font-semibold text-fg">{value}</div>
      {sub && <div className="text-[11px] text-fg-faint mt-0.5">{sub}</div>}
    </div>
  )
}

function ActivityHeatmap({ data }: { data: Array<{ day: string; sessions: number; cost: number }> }) {
  const today = new Date()
  const cells: Array<{ date: string; sessions: number; cost: number }> = []
  const dataMap = new Map(data.map(d => [d.day, d]))

  for (let i = 89; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const key = d.toISOString().split('T')[0]
    const entry = dataMap.get(key)
    cells.push({ date: key, sessions: entry?.sessions || 0, cost: entry?.cost || 0 })
  }

  function cellColor(n: number): string {
    if (n === 0) return 'var(--color-heatmap-0)'
    if (n <= 2) return 'var(--color-heatmap-1)'
    if (n <= 5) return 'var(--color-heatmap-2)'
    return 'var(--color-heatmap-3)'
  }

  const weeks: typeof cells[][] = []
  const firstDay = new Date(cells[0].date).getDay()
  let currentWeek: typeof cells[] = Array(firstDay).fill({ date: '', sessions: 0, cost: 0 })

  for (const cell of cells) {
    currentWeek.push(cell)
    if (currentWeek.length === 7) {
      weeks.push(currentWeek)
      currentWeek = []
    }
  }
  if (currentWeek.length > 0) weeks.push(currentWeek)

  return (
    <div className="flex gap-0.5">
      {weeks.map((week, wi) => (
        <div key={wi} className="flex flex-col gap-0.5">
          {week.map((cell, di) => (
            <div key={di} className="w-3.5 h-3.5 rounded-sm"
              style={{ backgroundColor: cell.date ? cellColor(cell.sessions) : 'transparent' }}
              title={cell.date ? `${cell.date}: ${cell.sessions} sessions` : ''} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function Dashboard() {
  const store = useDashboardStore()
  const switchSession = useSessionStore(s => s.switchSession)

  const withTokens = store.tokensByProject.filter(p => p.tokens > 0)
  const maxTokens = withTokens[0]?.tokens || 1
  const colors = ['var(--color-accent)', 'var(--color-tool-read)', 'var(--color-tool-write)', 'var(--color-tool-edit)', 'var(--color-tool-bash)']

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-8 py-10 space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-fg">Dashboard</h2>
          <button onClick={store.close} className="text-xs text-fg-dim hover:text-fg px-3 py-1 rounded border border-border hover:bg-surface-hover transition-colors">
            &larr; Back
          </button>
        </div>

        {/* Card 1: Token Usage */}
        <Card title="Token Usage" extra={<TimeRangeSelector />}>
          <div className="mb-5">
            <div className="text-3xl font-semibold text-fg">
              {store.totalTokens.tokens > 0 ? ft(store.totalTokens.tokens) + ' tokens' : fc(store.totalCost.total)}
            </div>
            <div className="text-xs text-fg-dim mt-1">
              across {store.totalCost.count} sessions
              {store.totalTokens.tokens > 0 && store.totalTokens.cost > 0 && (
                <span className="text-fg-faint ml-2">({fc(store.totalTokens.cost)})</span>
              )}
            </div>
          </div>

          {/* Bar chart: tokens per project (fallback to sessions when no token data) */}
          {(() => {
            // Prefer tokens, fallback to session count per project
            if (withTokens.length > 0) {
              return (
                <div className="space-y-2.5 mb-5">
                  {withTokens.slice(0, 8).map((p, i) => (
                    <div key={p.project_path}>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-xs text-fg-muted font-mono truncate">{pname(p.project_path)}</span>
                        <span className="text-xs text-fg font-mono">
                          {ft(p.tokens)}
                          {p.cost > 0 && <span className="text-fg-faint ml-1.5">{fc(p.cost)}</span>}
                        </span>
                      </div>
                      <div className="h-4 bg-surface-active rounded overflow-hidden">
                        <div className="h-full rounded" style={{ width: `${(p.tokens / maxTokens) * 100}%`, backgroundColor: colors[i % colors.length] }} />
                      </div>
                    </div>
                  ))}
                </div>
              )
            }
            // Fallback: show by session count
            const byCount = store.tokensByProject.filter(p => p.sessions > 0).sort((a, b) => b.sessions - a.sessions)
            if (byCount.length === 0) return (
              <div className="text-xs text-fg-dim py-2 mb-4">No session data yet</div>
            )
            const maxSessions = byCount[0]?.sessions || 1
            return (
              <div className="space-y-2.5 mb-5">
                {byCount.slice(0, 8).map((p, i) => (
                  <div key={p.project_path}>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs text-fg-muted font-mono truncate">{pname(p.project_path)}</span>
                      <span className="text-xs text-fg font-mono">
                        {p.sessions} sessions
                        {p.cost > 0 && <span className="text-fg-faint ml-1.5">{fc(p.cost)}</span>}
                      </span>
                    </div>
                    <div className="h-4 bg-surface-active rounded overflow-hidden">
                      <div className="h-full rounded" style={{ width: `${(p.sessions / maxSessions) * 100}%`, backgroundColor: colors[i % colors.length] }} />
                    </div>
                  </div>
                ))}
              </div>
            )
          })()}

          {/* Model pills */}
          <div className="flex flex-wrap gap-2">
            {store.costByModel.filter(m => m.model).map(m => (
              <span key={m.model} className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-active text-fg-muted">
                {(m.model || '').replace('[1m]', '')}: {m.sessions} sessions
                {m.cost > 0 && <span className="text-fg-faint ml-1">({fc(m.cost)})</span>}
              </span>
            ))}
          </div>
        </Card>

        {/* Card 2: Activity */}
        <Card title="Activity">
          <ActivityHeatmap data={store.activity} />
          <div className="flex gap-6 mt-4 text-xs text-fg-dim font-mono">
            <span>Total: {store.totalCost.count} sessions</span>
            <span>Avg/day: {(store.totalCost.count / 90).toFixed(1)}</span>
            {store.efficiency.avg_cost > 0 && (
              <span className="text-fg-faint">Avg cost: {fc(store.efficiency.avg_cost)}</span>
            )}
          </div>
        </Card>

        {/* Card 3: Efficiency */}
        <Card title="Efficiency">
          <div className="grid grid-cols-3 gap-4 mb-6">
            <MetricCard
              label="Avg Tokens/Session"
              value={ft(store.efficiency.avg_tokens)}
              sub={store.efficiency.avg_cost > 0 ? fc(store.efficiency.avg_cost) + '/session' : undefined}
            />
            <MetricCard label="Cache Hit Rate" value={`${store.efficiency.cache_rate.toFixed(1)}%`} />
            <MetricCard label="Total Sessions" value={String(store.totalCost.count)}
              sub={store.totalCost.total > 0 ? `${fc(store.totalCost.total)} total` : undefined} />
          </div>

          {/* Top sessions */}
          <div className="text-xs">
            <div className="grid grid-cols-[1fr_100px_80px_70px] gap-2 px-2 py-1 text-fg-faint uppercase tracking-wider text-[10px]">
              <span>Title</span><span>Project</span><span className="text-right">Tokens</span><span className="text-right">Cost</span>
            </div>
            {store.topByTokens.filter(s => {
              const t = ((s as any).total_input_tokens || 0) + ((s as any).total_output_tokens || 0)
              return t > 0 || s.total_cost_usd > 0
            }).map((s, i) => {
              const tokens = ((s as any).total_input_tokens || 0) + ((s as any).total_output_tokens || 0)
              return (
                <button key={s.id} onClick={() => { store.close(); switchSession(s.id) }}
                  className={`w-full grid grid-cols-[1fr_100px_80px_70px] gap-2 px-2 py-1.5 rounded text-left hover:bg-surface-hover transition-colors ${i % 2 === 0 ? 'bg-transparent' : 'bg-surface/50'}`}>
                  <span className="text-fg-muted truncate">{s.title}</span>
                  <span className="text-fg-dim truncate font-mono">{pname(s.project_path)}</span>
                  <span className="text-fg-muted text-right font-mono">{tokens > 0 ? ft(tokens) : '-'}</span>
                  <span className="text-fg-faint text-right font-mono">{s.total_cost_usd > 0 ? fc(s.total_cost_usd) : '-'}</span>
                </button>
              )
            })}
          </div>
        </Card>

        {/* Card 4: CLAUDE.md Tracker */}
        <Card title="CLAUDE.md Tracker">
          {store.checkpoints.length === 0 ? (
            <div className="text-xs text-fg-dim py-4">Edit your CLAUDE.md in the References section to start tracking changes</div>
          ) : (
            <div className="space-y-3">
              {store.checkpoints.map(cp => (
                <div key={cp.id} className="flex items-center gap-3 text-xs">
                  <span className="text-fg-faint font-mono shrink-0">{new Date(cp.timestamp).toLocaleDateString()}</span>
                  <span className="text-fg-dim font-mono">{cp.content_hash.slice(0, 8)}</span>
                  <span className="text-fg-dim">{cp.content_length} chars</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
