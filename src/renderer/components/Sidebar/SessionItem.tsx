import { useState, useRef, useEffect, useCallback } from 'react'
import { useSessionStore, type SessionEntry } from '../../stores/sessionStore'
import { useConversationStore } from '../../stores/conversationStore'

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  const weeks = Math.floor(days / 7)
  if (weeks < 5) return `${weeks}w ago`
  return new Date(dateStr).toLocaleDateString()
}

function projectName(path: string): string {
  if (!path) return ''
  const parts = path.replace(/\/+$/, '').split('/')
  return parts[parts.length - 1] || path
}

interface Props {
  session: SessionEntry
  active: boolean
  onClick: () => void
}

export function SessionItem({ session, active, onClick }: Props) {
  const [showMenu, setShowMenu] = useState(false)
  const [isRenaming, setIsRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const renameRef = useRef<HTMLInputElement>(null)
  const pinSession = useSessionStore(s => s.pinSession)
  const unpinSession = useSessionStore(s => s.unpinSession)
  const loadSessions = useSessionStore(s => s.loadSessions)
  const pinnedSessions = useSessionStore(s => s.pinnedSessions)
  const isFull = pinnedSessions.length >= 5
  const processState = useConversationStore(s => s.processState)
  const pendingPermissions = useConversationStore(s => s.pendingPermissions)
  const activeProcessIds = useSessionStore(s => s.activeProcessIds)
  const isStreaming = active
    ? (processState === 'streaming' || processState === 'spawning')
    : activeProcessIds.includes(session.id)
  const needsPermission = active && pendingPermissions.length > 0

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    setShowMenu(!showMenu)
  }

  // Close menu on outside click
  useEffect(() => {
    if (!showMenu) return
    const handler = () => setShowMenu(false)
    const timer = setTimeout(() => document.addEventListener('click', handler), 0)
    return () => { clearTimeout(timer); document.removeEventListener('click', handler) }
  }, [showMenu])

  const startRename = useCallback(() => {
    setShowMenu(false)
    setRenameValue(session.title)
    setIsRenaming(true)
  }, [session.title])

  useEffect(() => {
    if (isRenaming && renameRef.current) {
      renameRef.current.focus()
      renameRef.current.select()
    }
  }, [isRenaming])

  const commitRename = useCallback(async () => {
    const trimmed = renameValue.trim()
    if (trimmed && trimmed !== session.title) {
      await window.c4.renameSession(session.id, trimmed)
      await loadSessions()
    }
    setIsRenaming(false)
  }, [renameValue, session.id, session.title, loadSessions])

  const cancelRename = useCallback(() => {
    setIsRenaming(false)
  }, [])

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commitRename()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelRename()
    }
  }

  if (isRenaming) {
    return (
      <div className="w-full px-2.5 py-1">
        <input
          ref={renameRef}
          value={renameValue}
          onChange={e => setRenameValue(e.target.value)}
          onKeyDown={handleRenameKeyDown}
          onBlur={commitRename}
          className="w-full bg-bg border border-accent/50 rounded-md px-2 py-0.5 text-[11px] text-fg outline-none focus:ring-1 focus:ring-accent/40"
          maxLength={100}
        />
      </div>
    )
  }

  return (
    <button
      onClick={onClick}
      onContextMenu={handleContextMenu}
      onDoubleClick={startRename}
      className={`
        relative w-full text-left px-2.5 py-1.5 rounded-md transition-all cursor-pointer group
        ${active
          ? 'bg-surface-active text-fg'
          : 'hover:bg-surface-hover text-fg-muted'
        }
        ${needsPermission ? 'permission-glow' : ''}
      `}
      title={`${session.title}\n${projectName(session.projectPath)} · ${timeAgo(session.updatedAt)}`}
    >
      <div className="flex items-center gap-1.5 text-[11px] truncate leading-tight">
        {/* Status icon: orange=needs permission, green pulsing=streaming, green solid=active, gray=inactive */}
        {needsPermission ? (
          <span className="inline-block w-1.5 h-1.5 rounded-full shrink-0 animate-pulse" style={{ backgroundColor: '#f59e0b' }} />
        ) : isStreaming ? (
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-success animate-pulse shrink-0" />
        ) : active ? (
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-success shrink-0 opacity-70" />
        ) : (
          <span className="inline-block w-1.5 h-1.5 rounded-full border border-fg-faint shrink-0 opacity-40" />
        )}
        <span className="truncate">{session.title}</span>
        <span className="ml-auto text-[9px] text-fg-faint shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">{timeAgo(session.updatedAt)}</span>
      </div>

      {showMenu && (
        <div
          className="absolute right-2 top-full mt-1 z-30 w-36 rounded-md border border-border bg-surface shadow-xl overflow-hidden"
          onClick={e => e.stopPropagation()}
        >
          <button
            onClick={startRename}
            className="w-full text-left px-3 py-1.5 text-xs text-fg-muted hover:bg-surface-hover transition-colors"
          >
            Rename
          </button>
          {session.pinned ? (
            <button
              onClick={() => { unpinSession(session.id); setShowMenu(false) }}
              className="w-full text-left px-3 py-1.5 text-xs text-fg-muted hover:bg-surface-hover transition-colors"
            >
              Unpin from Vibe
            </button>
          ) : (
            <button
              onClick={() => { pinSession(session.id); setShowMenu(false) }}
              disabled={isFull}
              className="w-full text-left px-3 py-1.5 text-xs text-fg-muted hover:bg-surface-hover transition-colors disabled:opacity-40 disabled:cursor-default"
            >
              {isFull ? 'Vibe full (5/5)' : 'Pin to Vibe'}
            </button>
          )}
        </div>
      )}
    </button>
  )
}
