import type { SessionEntry } from '../../stores/sessionStore'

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
  return (
    <button
      onClick={onClick}
      className={`
        w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer
        ${active
          ? 'bg-surface-active border-l-2 border-accent'
          : 'hover:bg-surface-hover border-l-2 border-transparent'
        }
      `}
    >
      <div className="text-[13px] text-fg truncate leading-snug">
        {session.title}
      </div>
      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-fg-dim">
        <span className="truncate">{projectName(session.projectPath)}</span>
        <span className="text-fg-faint">·</span>
        <span className="shrink-0">{timeAgo(session.updatedAt)}</span>
      </div>
    </button>
  )
}
