import { useConversationStore } from '../stores/conversationStore'

const STATE_COLORS: Record<string, string> = {
  idle: '#636363',
  spawning: '#d4a856',
  streaming: '#6ec99a',
  error: '#f87171',
}

const STATE_LABELS: Record<string, string> = {
  idle: 'Idle',
  spawning: 'Starting...',
  streaming: 'Streaming',
  error: 'Error',
}

export function StatusBar() {
  const processState = useConversationStore(s => s.processState)
  const cwd = useConversationStore(s => s.cwd)
  const sessionId = useConversationStore(s => s.sessionId)
  const totalCost = useConversationStore(s => s.totalCost)

  const dotColor = STATE_COLORS[processState] || STATE_COLORS.idle

  return (
    <div className="shrink-0 flex items-center gap-3 px-4 h-7 bg-surface text-[11px] text-fg-dim font-mono select-none border-t border-surface-active">
      <span className="flex items-center gap-1.5">
        <span
          className="inline-block w-2 h-2 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
        {STATE_LABELS[processState] || processState}
      </span>

      {cwd && (
        <>
          <span className="text-fg-faint">|</span>
          <span className="truncate max-w-[200px]" title={cwd}>{cwd}</span>
        </>
      )}

      <span className="flex-1" />

      {totalCost > 0 && (
        <span title="Session cost">${totalCost.toFixed(4)}</span>
      )}

      {sessionId && (
        <span className="text-fg-faint" title={sessionId}>
          {sessionId.slice(0, 8)}
        </span>
      )}
    </div>
  )
}
