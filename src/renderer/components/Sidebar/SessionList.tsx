import type { SessionEntry } from '../../stores/sessionStore'
import { SessionItem } from './SessionItem'

interface Props {
  sessions: SessionEntry[]
  activeSessionId: string | null
  onSelect: (id: string) => void
}

interface Groups {
  today: SessionEntry[]
  thisWeek: SessionEntry[]
  older: SessionEntry[]
}

function groupSessions(sessions: SessionEntry[]): Groups {
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const weekStart = todayStart - (now.getDay() * 86400000)

  const groups: Groups = { today: [], thisWeek: [], older: [] }

  for (const s of sessions) {
    const t = new Date(s.updatedAt).getTime()
    if (t >= todayStart) groups.today.push(s)
    else if (t >= weekStart) groups.thisWeek.push(s)
    else groups.older.push(s)
  }

  return groups
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="px-2.5 pt-3 pb-1 text-[10px] font-medium uppercase tracking-wider text-fg-faint select-none">
      {title}
    </div>
  )
}

export function SessionList({ sessions, activeSessionId, onSelect }: Props) {
  const { today, thisWeek, older } = groupSessions(sessions)

  if (sessions.length === 0) {
    return (
      <div className="px-3 py-8 text-center text-xs text-fg-dim">
        No sessions yet
      </div>
    )
  }

  return (
    <div className="space-y-0.5">
      {today.length > 0 && (
        <>
          <SectionHeader title="Today" />
          {today.map(s => (
            <SessionItem key={s.id} session={s} active={s.id === activeSessionId} onClick={() => onSelect(s.id)} />
          ))}
        </>
      )}

      {thisWeek.length > 0 && (
        <>
          <SectionHeader title="This Week" />
          {thisWeek.map(s => (
            <SessionItem key={s.id} session={s} active={s.id === activeSessionId} onClick={() => onSelect(s.id)} />
          ))}
        </>
      )}

      {older.length > 0 && (
        <>
          <SectionHeader title="Older" />
          {older.map(s => (
            <SessionItem key={s.id} session={s} active={s.id === activeSessionId} onClick={() => onSelect(s.id)} />
          ))}
        </>
      )}
    </div>
  )
}
