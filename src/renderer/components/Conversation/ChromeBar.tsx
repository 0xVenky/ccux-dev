import { useState } from 'react'
import { useConversationStore } from '../../stores/conversationStore'
import { useGitStore } from '../../stores/gitStore'
import { useSettingsStore } from '../../stores/settingsStore'

function formatTokens(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return String(n)
}

function ContextGauge() {
  const contextUsed = useConversationStore(s => s.contextUsed)
  const contextWindow = useConversationStore(s => s.contextWindow)

  if (contextUsed === 0) return null
  const used = contextUsed

  const ratio = Math.min(used / contextWindow, 1)
  const percent = ratio * 100
  const color = percent < 50 ? 'var(--color-tool-write)' : percent < 80 ? 'var(--color-tool-edit)' : 'var(--color-diff-del)'

  return (
    <div className="flex items-center gap-1.5" title={`${used.toLocaleString()} / ${contextWindow.toLocaleString()} tokens`}>
      <div className="w-12 h-1 rounded-full bg-surface-active overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${percent}%`, backgroundColor: color }}
        />
      </div>
      <span className="text-[10px] font-mono text-fg-dim">
        {formatTokens(used)}/{formatTokens(contextWindow)}
      </span>
    </div>
  )
}

export function ChromeBar() {
  const model = useConversationStore(s => s.model)
  const sessionId = useConversationStore(s => s.sessionId)
  const hasGit = useGitStore(s => s.hasGit)
  const isClean = useGitStore(s => s.isClean)
  const openCommitDialog = useGitStore(s => s.openCommitDialog)
  const mode = useSettingsStore(s => s.mode)
  const isGuided = mode === 'guided'

  const [copied, setCopied] = useState(false)
  const handleNewSession = () => window.c4.newSession()

  const handleCopySessionId = () => {
    if (!sessionId) return
    navigator.clipboard.writeText(sessionId).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div
      className="flex items-center gap-3 pr-4 h-11 bg-bg-deep shrink-0 select-none"
      style={{ WebkitAppRegion: 'drag' as unknown as string, paddingLeft: 80 }}
    >
      {model && (
        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-accent/15 text-accent">
          {model.replace('[1m]', '')}
        </span>
      )}

      <span
        className={`text-xs truncate flex-1 ${sessionId ? 'cursor-pointer hover:text-fg transition-colors' : ''} ${copied ? 'text-accent' : 'text-fg-dim'}`}
        style={{ WebkitAppRegion: 'no-drag' as unknown as string }}
        onClick={handleCopySessionId}
        title={sessionId ? `Click to copy full session ID: ${sessionId}` : undefined}
      >
        {copied ? 'Copied!' : sessionId ? `Session ${sessionId.slice(0, 8)}` : 'New Session'}
      </span>

      <div className="flex items-center gap-3" style={{ WebkitAppRegion: 'no-drag' as unknown as string }}>
        {!isGuided && <ContextGauge />}
        {hasGit && !isClean && (
          <button
            onClick={openCommitDialog}
            className="text-xs px-2 py-0.5 rounded bg-tool-write/15 text-tool-write hover:bg-tool-write/25 transition-colors"
            title="Commit changes"
          >
            Commit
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
