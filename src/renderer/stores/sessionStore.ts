import { create } from 'zustand'
import { useConversationStore } from './conversationStore'
import type { Message } from '../types'

export interface SessionEntry {
  id: string
  title: string
  projectPath: string
  model: string | null
  totalCost: number
  createdAt: string
  updatedAt: string
  pinned: boolean
  pinColor: string | null
}

const PIN_COLORS = ['#6ec99a', '#6bc5c5', '#d4a856', '#c9895a', '#a78bfa']

interface SessionState {
  sessions: SessionEntry[]
  pinnedSessions: SessionEntry[]
  activeSessionId: string | null
  sidebarOpen: boolean
  activeProcessIds: string[]

  loadSessions: () => Promise<void>
  loadPinned: () => Promise<void>
  switchSession: (id: string) => Promise<void>
  pinSession: (id: string) => Promise<boolean>
  unpinSession: (id: string) => Promise<void>
  setActiveSessionId: (id: string | null) => void
  setActiveProcessIds: (ids: string[]) => void
  toggleSidebar: () => void
}

function toEntry(row: SessionInfo): SessionEntry {
  return {
    id: row.id,
    title: row.title,
    projectPath: row.project_path,
    model: row.model,
    totalCost: row.total_cost_usd,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pinned: row.pinned === 1,
    pinColor: row.pin_color || null,
  }
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessions: [],
  pinnedSessions: [],
  activeSessionId: null,
  sidebarOpen: true,
  activeProcessIds: [],

  loadSessions: async () => {
    const rows = await window.c4.listSessions()
    set({ sessions: rows.map(toEntry) })
  },

  loadPinned: async () => {
    const rows = await window.c4.pinnedSessions()
    set({ pinnedSessions: rows.map(toEntry) })
  },

  switchSession: async (id: string) => {
    const result = await window.c4.switchSession(id)
    const convStore = useConversationStore.getState()

    convStore.loadConversation({
      messages: result.messages as Message[],
      sessionId: result.sessionId,
      cwd: result.cwd,
      model: result.model || null,
    })

    set({ activeSessionId: id })
  },

  pinSession: async (id: string) => {
    const count = await window.c4.pinCount()
    const color = PIN_COLORS[count % PIN_COLORS.length]
    const ok = await window.c4.pinSession(id, color)
    if (ok) {
      await get().loadSessions()
      await get().loadPinned()
    }
    return ok
  },

  unpinSession: async (id: string) => {
    await window.c4.unpinSession(id)
    await get().loadSessions()
    await get().loadPinned()
  },

  setActiveSessionId: (id: string | null) => set({ activeSessionId: id }),

  setActiveProcessIds: (ids: string[]) => set({ activeProcessIds: ids }),

  toggleSidebar: () => set(s => ({ sidebarOpen: !s.sidebarOpen })),
}))
