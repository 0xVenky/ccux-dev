import { create } from 'zustand'

export interface SearchResult {
  sessionId: string
  title: string
  projectPath: string
  snippet: string
}

interface SearchState {
  query: string
  results: SearchResult[]
  isSearching: boolean
  isBackfilling: boolean
  backfillProgress: number // 0-100

  setQuery: (q: string) => void
  search: (q: string) => Promise<void>
  clearSearch: () => void
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let backfillDone = false
let backfillPromise: Promise<void> | null = null

async function ensureBackfill(): Promise<void> {
  if (backfillDone) return
  if (backfillPromise) return backfillPromise
  backfillPromise = (async () => {
    try {
      await window.c4.backfillSearchIndex()
    } catch {
      // Backfill failed — search will still work on title matches
    } finally {
      backfillDone = true
      backfillPromise = null
    }
  })()
  return backfillPromise
}

export const useSearchStore = create<SearchState>((set, get) => ({
  query: '',
  results: [],
  isSearching: false,
  isBackfilling: false,
  backfillProgress: 0,

  setQuery: (q: string) => {
    set({ query: q })
    if (debounceTimer) clearTimeout(debounceTimer)
    if (!q.trim()) {
      set({ results: [], isSearching: false })
      return
    }
    debounceTimer = setTimeout(() => get().search(q), 300)
  },

  search: async (q: string) => {
    if (!q.trim()) { set({ results: [], isSearching: false }); return }
    set({ isSearching: true })
    // Ensure index is backfilled on first search
    if (!backfillDone) {
      set({ isBackfilling: true })
      await ensureBackfill()
      set({ isBackfilling: false })
    }
    try {
      const results = await window.c4.searchSessions(q)
      // Only update if query hasn't changed
      if (get().query === q) {
        set({ results, isSearching: false })
      }
    } catch {
      set({ results: [], isSearching: false })
    }
  },

  clearSearch: () => {
    if (debounceTimer) clearTimeout(debounceTimer)
    set({ query: '', results: [], isSearching: false })
  },
}))
