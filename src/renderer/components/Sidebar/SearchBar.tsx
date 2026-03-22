import { useRef, useEffect } from 'react'
import { useSearchStore } from '../../stores/searchStore'
import { useSessionStore } from '../../stores/sessionStore'

export function SearchBar() {
  const query = useSearchStore(s => s.query)
  const setQuery = useSearchStore(s => s.setQuery)
  const clearSearch = useSearchStore(s => s.clearSearch)
  const results = useSearchStore(s => s.results)
  const isSearching = useSearchStore(s => s.isSearching)
  const isBackfilling = useSearchStore(s => s.isBackfilling)
  const switchSession = useSessionStore(s => s.switchSession)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && query) {
        e.preventDefault()
        clearSearch()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [query, clearSearch])

  const handleSelect = (sessionId: string) => {
    switchSession(sessionId)
    clearSearch()
  }

  const isActive = query.trim().length > 0

  return (
    <div className="px-3 pb-2">
      <div className="relative">
        <svg
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-dim"
          width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
        >
          <circle cx="11" cy="11" r="8" />
          <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search sessions..."
          className="w-full pl-8 pr-7 py-2 rounded-lg bg-surface border border-surface-active text-xs text-fg placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40 transition-shadow"
        />
        {isActive && (
          <button
            onClick={clearSearch}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-dim hover:text-fg transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {/* Search results */}
      {isActive && (
        <div className="mt-1 space-y-0.5 max-h-[60vh] overflow-y-auto">
          {isBackfilling && (
            <div className="text-xs text-fg-dim px-2 py-3 text-center">Indexing sessions...</div>
          )}
          {isSearching && !isBackfilling && results.length === 0 && (
            <div className="text-xs text-fg-dim px-2 py-3 text-center">Searching...</div>
          )}
          {!isSearching && results.length === 0 && query.trim() && (
            <div className="text-xs text-fg-dim px-2 py-3 text-center">No results</div>
          )}
          {results.map(r => (
            <button
              key={r.sessionId}
              onClick={() => handleSelect(r.sessionId)}
              className="w-full text-left px-2 py-2 rounded-lg hover:bg-surface-hover transition-colors"
            >
              <div className="text-xs text-fg truncate">{r.title}</div>
              {r.projectPath && (
                <div className="text-[10px] text-fg-dim truncate">{r.projectPath.split('/').pop()}</div>
              )}
              {r.snippet && (
                <div
                  className="text-[10px] text-fg-faint truncate mt-0.5"
                  dangerouslySetInnerHTML={{ __html: r.snippet }}
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
