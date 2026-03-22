import { useEffect, useMemo } from 'react'
import { useSessionStore } from '../../stores/sessionStore'
import { useConversationStore } from '../../stores/conversationStore'
import { useDashboardStore } from '../../stores/dashboardStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useSearchStore } from '../../stores/searchStore'
import { useProjectStore } from '../../stores/projectStore'
import { SessionList } from './SessionList'
import { VibeCoding } from './VibeCoding'
import { SearchBar } from './SearchBar'
import { SkillsList } from './SkillsList'
import { ReferencesList } from './ReferencesList'

export function Sidebar() {
  const sessions = useSessionStore(s => s.sessions)
  const activeSessionId = useSessionStore(s => s.activeSessionId)
  const sidebarOpen = useSessionStore(s => s.sidebarOpen)
  const loadSessions = useSessionStore(s => s.loadSessions)
  const loadPinned = useSessionStore(s => s.loadPinned)
  const switchSession = useSessionStore(s => s.switchSession)
  const convSessionId = useConversationStore(s => s.sessionId)
  const openDashboard = useDashboardStore(s => s.open)
  const openSettings = useSettingsStore(s => s.openSettings)
  const searchActive = useSearchStore(s => s.query.trim().length > 0)
  const activeProject = useProjectStore(s => s.activeProject)

  // Filter sessions by active project
  const filteredSessions = useMemo(() => {
    if (!activeProject) return sessions
    return sessions.filter(s => s.projectPath === activeProject)
  }, [sessions, activeProject])

  // Load sessions and pinned on mount and listen for updates
  useEffect(() => {
    loadSessions()
    loadPinned()
    const unsub = window.c4.onSessionsUpdated(() => {
      loadSessions()
      loadPinned()
    })
    return unsub
  }, [loadSessions, loadPinned])

  // Sync active session with conversation store
  useEffect(() => {
    if (convSessionId) {
      useSessionStore.getState().setActiveSessionId(convSessionId)
    }
  }, [convSessionId])

  const handleNewSession = async () => {
    if (activeProject) {
      // Project selected — use its path
      await window.c4.setCwd(activeProject)
    } else {
      const dir = await window.c4.pickDirectory()
      if (dir === null) {
        // User cancelled picker — still create session with current cwd
      }
    }
    window.c4.newSession()
  }

  const handleNewSessionQuick = () => {
    if (activeProject) {
      window.c4.setCwd(activeProject)
    }
    window.c4.newSession()
  }

  return (
    <div
      className="shrink-0 flex flex-col bg-bg-deep border-r border-border-muted overflow-hidden transition-all duration-200"
      style={{ width: sidebarOpen ? 250 : 0 }}
    >
      <div className="flex flex-col h-full min-w-[250px] pt-2">
        {/* New Session button */}
        <div className="px-3 pb-2">
          <button
            onClick={handleNewSessionQuick}
            onContextMenu={(e) => { e.preventDefault(); handleNewSession() }}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-surface border border-surface-active text-fg-muted text-[11px] hover:text-fg hover:bg-surface-hover transition-colors"
            title="New session (right-click to pick directory)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
            New Session
          </button>
        </div>

        {/* Search bar */}
        <SearchBar />

        {/* When search is active, results replace the normal lists */}
        {!searchActive && (
          <div className="flex-1 overflow-y-auto px-1">
            <SkillsList />
            <ReferencesList />
            <VibeCoding />
            <SessionList
              sessions={filteredSessions}
              activeSessionId={activeSessionId}
              onSelect={switchSession}
            />
          </div>
        )}

        {searchActive && (
          <div className="flex-1" />
        )}

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between px-3 py-1.5 text-[10px] text-fg-faint border-t border-border-muted">
          <div className="flex items-center gap-1.5">
            <button
              onClick={openDashboard}
              className="text-fg-dim hover:text-fg transition-colors"
              title="Dashboard (Cmd+D)"
            >
              Dashboard
            </button>
            <span className="text-fg-faint">|</span>
            <span>{filteredSessions.length} session{filteredSessions.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={openSettings}
              className="text-fg-dim hover:text-fg transition-colors"
              title="Settings"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
              </svg>
            </button>
            <kbd className="font-mono">{'\u2318'}B</kbd>
          </div>
        </div>
      </div>
    </div>
  )
}
