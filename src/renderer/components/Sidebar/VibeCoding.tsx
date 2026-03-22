import { useState } from 'react'
import { useSessionStore, type SessionEntry } from '../../stores/sessionStore'
import { useConversationStore } from '../../stores/conversationStore'

function projectName(path: string): string {
  if (!path) return ''
  const parts = path.replace(/\/+$/, '').split('/')
  return parts[parts.length - 1] || path
}

function VibeItem({ session, active, onClick, onUnpin }: {
  session: SessionEntry
  active: boolean
  onClick: () => void
  onUnpin: () => void
}) {
  const processState = useConversationStore(s => s.processState)
  const activeSessionId = useSessionStore(s => s.activeSessionId)
  const isRunning = active && (processState === 'streaming' || processState === 'spawning')

  const [showMenu, setShowMenu] = useState(false)

  return (
    <button
      onClick={onClick}
      onContextMenu={e => { e.preventDefault(); setShowMenu(!showMenu) }}
      className={`
        relative w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer
        ${active ? 'bg-surface-active' : 'hover:bg-surface-hover'}
      `}
      style={{ borderLeft: `3px solid ${session.pinColor || 'var(--color-accent)'}` }}
    >
      <div className="flex items-center gap-1.5">
        {isRunning && (
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-tool-write animate-pulse shrink-0" />
        )}
        <span className="text-[13px] text-fg truncate leading-snug">{session.title}</span>
      </div>
      <div className="text-[11px] text-fg-dim truncate mt-0.5 pl-0.5">
        {projectName(session.projectPath)}
      </div>

      {showMenu && (
        <div
          className="absolute right-2 top-full mt-1 z-30 w-24 rounded-md border border-border bg-surface shadow-xl overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
          <button
            onClick={() => { onUnpin(); setShowMenu(false) }}
            className="w-full text-left px-3 py-1.5 text-xs text-fg-muted hover:bg-surface-hover transition-colors"
          >
            Unpin
          </button>
        </div>
      )}
    </button>
  )
}

export function VibeCoding() {
  const pinnedSessions = useSessionStore(s => s.pinnedSessions)
  const activeSessionId = useSessionStore(s => s.activeSessionId)
  const switchSession = useSessionStore(s => s.switchSession)
  const unpinSession = useSessionStore(s => s.unpinSession)
  const [collapsed, setCollapsed] = useState(false)

  return (
    <div>
      <div className="flex items-center justify-between px-3 pt-4 pb-1">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-fg-faint select-none hover:text-fg-dim transition-colors"
        >
          <svg
            className={`w-3 h-3 transition-transform ${collapsed ? '' : 'rotate-90'}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          Vibe Coding
        </button>
        <span className="text-[10px] text-fg-faint font-mono">{pinnedSessions.length}/5</span>
      </div>
      {!collapsed && (
        <div className="space-y-0.5">
          {pinnedSessions.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-fg-faint">
              Right-click a session to pin
            </div>
          ) : (
            pinnedSessions.map(s => (
              <VibeItem
                key={s.id}
                session={s}
                active={s.id === activeSessionId}
                onClick={() => switchSession(s.id)}
                onUnpin={() => unpinSession(s.id)}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}
