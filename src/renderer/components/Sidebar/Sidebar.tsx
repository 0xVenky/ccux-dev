import { useEffect } from 'react'
import { useSessionStore } from '../../stores/sessionStore'
import { useConversationStore } from '../../stores/conversationStore'
import { SessionList } from './SessionList'

export function Sidebar() {
  const sessions = useSessionStore(s => s.sessions)
  const activeSessionId = useSessionStore(s => s.activeSessionId)
  const sidebarOpen = useSessionStore(s => s.sidebarOpen)
  const loadSessions = useSessionStore(s => s.loadSessions)
  const switchSession = useSessionStore(s => s.switchSession)
  const convSessionId = useConversationStore(s => s.sessionId)

  // Load sessions on mount and listen for updates
  useEffect(() => {
    loadSessions()
    const unsub = window.c4.onSessionsUpdated(() => loadSessions())
    return unsub
  }, [loadSessions])

  // Sync active session with conversation store
  useEffect(() => {
    if (convSessionId) {
      useSessionStore.getState().setActiveSessionId(convSessionId)
    }
  }, [convSessionId])

  const handleNewSession = async () => {
    const dir = await window.c4.pickDirectory()
    if (dir === null) {
      // User cancelled picker — still create session with current cwd
    }
    window.c4.newSession()
  }

  const handleNewSessionQuick = () => {
    window.c4.newSession()
  }

  return (
    <div
      className="shrink-0 flex flex-col bg-bg border-r border-surface-active overflow-hidden transition-all duration-200"
      style={{ width: sidebarOpen ? 256 : 0 }}
    >
      <div className="flex flex-col h-full min-w-[256px]">
        {/* Drag region */}
        <div className="h-11 shrink-0" style={{ WebkitAppRegion: 'drag' as unknown as string }} />

        {/* New Session button */}
        <div className="px-3 pb-2">
          <button
            onClick={handleNewSessionQuick}
            onContextMenu={(e) => { e.preventDefault(); handleNewSession() }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-[10px] bg-surface border border-surface-active text-fg-muted text-sm hover:text-fg hover:bg-surface-hover transition-colors"
            title="New session (right-click to pick directory)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
            New Session
          </button>
        </div>

        {/* Session list */}
        <div className="flex-1 overflow-y-auto px-1">
          <SessionList
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelect={switchSession}
          />
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between px-3 py-2 text-[11px] text-fg-faint border-t border-surface-active">
          <span>{sessions.length} session{sessions.length !== 1 ? 's' : ''}</span>
          <kbd className="font-mono">&#8984;B</kbd>
        </div>
      </div>
    </div>
  )
}
