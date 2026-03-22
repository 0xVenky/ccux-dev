import { create } from 'zustand'

type TimeRange = '7d' | '30d' | '90d' | 'all'

function daysFromRange(r: TimeRange): number {
  if (r === '7d') return 7
  if (r === '30d') return 30
  if (r === '90d') return 90
  return 0
}

interface DashboardState {
  isOpen: boolean
  timeRange: TimeRange
  tokensByProject: Array<{project_path: string; tokens: number; cost: number; sessions: number}>
  totalTokens: {tokens: number; cost: number; count: number}
  costByModel: Array<{model: string; cost: number; sessions: number}>
  totalCost: {total: number; count: number}
  activity: Array<{day: string; sessions: number; cost: number}>
  efficiency: {avg_tokens: number; cache_rate: number; avg_cost: number}
  topByTokens: SessionInfo[]
  checkpoints: Array<{id: number; content_hash: string; content_length: number; timestamp: string}>

  open: () => void
  close: () => void
  setTimeRange: (r: TimeRange) => void
  refresh: () => Promise<void>
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  isOpen: false,
  timeRange: '30d',
  tokensByProject: [],
  totalTokens: { tokens: 0, cost: 0, count: 0 },
  costByModel: [],
  totalCost: { total: 0, count: 0 },
  activity: [],
  efficiency: { avg_tokens: 0, cache_rate: 0, avg_cost: 0 },
  topByTokens: [],
  checkpoints: [],

  open: () => {
    set({ isOpen: true })
    get().refresh()
  },
  close: () => set({ isOpen: false }),
  setTimeRange: (r) => {
    set({ timeRange: r })
    get().refresh()
  },
  refresh: async () => {
    const days = daysFromRange(get().timeRange)
    const [tokensByProject, totalTokens, costByModel, totalCost, activity, efficiency, topByTokens] = await Promise.all([
      window.c4.dashboardTokensByProject(days),
      window.c4.dashboardTotalTokens(days),
      window.c4.dashboardCostByModel(days),
      window.c4.dashboardTotalCost(days),
      window.c4.dashboardActivity(),
      window.c4.dashboardEfficiency(days),
      window.c4.dashboardTopByTokens(10),
    ])
    set({ tokensByProject, totalTokens, costByModel, totalCost, activity, efficiency, topByTokens })
  },
}))
