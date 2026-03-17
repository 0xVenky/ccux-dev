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
}

interface SessionState {
  sessions: SessionEntry[]
  activeSessionId: string | null
  sidebarOpen: boolean

  loadSessions: () => Promise<void>
  switchSession: (id: string) => Promise<void>
  setActiveSessionId: (id: string | null) => void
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
  }
}

export const useSessionStore = create<SessionState>((set) => ({
  sessions: [],
  activeSessionId: null,
  sidebarOpen: true,

  loadSessions: async () => {
    const rows = await window.c4.listSessions()
    set({ sessions: rows.map(toEntry) })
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

  setActiveSessionId: (id: string | null) => set({ activeSessionId: id }),

  toggleSidebar: () => set(s => ({ sidebarOpen: !s.sidebarOpen })),
}))
