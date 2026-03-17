import { useConversationStore } from '../../stores/conversationStore'

export function ChromeBar() {
  const model = useConversationStore(s => s.model)
  const sessionId = useConversationStore(s => s.sessionId)
  const processState = useConversationStore(s => s.processState)
  const isStreaming = useConversationStore(s => s.isStreaming)

  const handleNewSession = () => window.c4.newSession()
  const handleStop = () => window.c4.killProcess()

  return (
    <div
      className="flex items-center gap-3 px-4 h-11 border-b border-surface-active shrink-0 select-none"
      style={{ WebkitAppRegion: 'drag' as unknown as string, paddingLeft: 80 }}
    >
      {model && (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-accent/15 text-accent">
          {model.replace('[1m]', '')}
        </span>
      )}

      <span className="text-xs text-fg-dim truncate flex-1">
        {sessionId ? `Session ${sessionId.slice(0, 8)}` : 'New Session'}
      </span>

      <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' as unknown as string }}>
        {isStreaming && (
          <button
            onClick={handleStop}
            className="text-xs px-2 py-0.5 rounded bg-error/15 text-error hover:bg-error/25 transition-colors"
          >
            Stop
          </button>
        )}
        <button
          onClick={handleNewSession}
          className="text-xs px-2 py-0.5 rounded bg-surface-hover text-fg-muted hover:text-fg hover:bg-surface-active transition-colors"
        >
          New
        </button>
      </div>
    </div>
  )
}
