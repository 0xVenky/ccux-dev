import { useEffect } from 'react'
import { useConversationStore } from '../stores/conversationStore'
import { useGitStore } from '../stores/gitStore'
import { useSettingsStore } from '../stores/settingsStore'
import { BranchSelector } from './Git/BranchSelector'

const STATE_COLORS: Record<string, string> = {
  idle: 'var(--color-fg-dim)',
  spawning: 'var(--color-tool-edit)',
  streaming: 'var(--color-tool-write)',
  error: 'var(--color-error)',
}

const STATE_LABELS: Record<string, string> = {
  idle: 'Idle',
  spawning: 'Starting...',
  streaming: 'Streaming',
  error: 'Error',
}

const GUIDED_STATE_LABELS: Record<string, string> = {
  idle: 'Ready',
  spawning: 'Starting...',
  streaming: 'Working...',
  error: 'Error',
}

export function StatusBar() {
  const processState = useConversationStore(s => s.processState)
  const cwd = useConversationStore(s => s.cwd)
  const sessionId = useConversationStore(s => s.sessionId)
  const totalCost = useConversationStore(s => s.totalCost)
  const mode = useSettingsStore(s => s.mode)
  const isGuided = mode === 'guided'

  const gitBranch = useGitStore(s => s.branch)
  const gitAdded = useGitStore(s => s.added)
  const gitModified = useGitStore(s => s.modified)
  const hasGit = useGitStore(s => s.hasGit)
  const setStatus = useGitStore(s => s.setStatus)
  const branchSelectorOpen = useGitStore(s => s.branchSelectorOpen)
  const openBranchSelector = useGitStore(s => s.openBranchSelector)
  const closeBranchSelector = useGitStore(s => s.closeBranchSelector)

  // Listen for git status updates from main process
  useEffect(() => {
    window.c4.gitStatus().then(setStatus)
    const unsub = window.c4.onGitStatusUpdate(setStatus)
    return unsub
  }, [setStatus])

  const dotColor = STATE_COLORS[processState] || STATE_COLORS.idle
  const dirtyCount = gitAdded + gitModified
  const labels = isGuided ? GUIDED_STATE_LABELS : STATE_LABELS

  return (
    <div className="shrink-0 flex items-center gap-3 px-4 h-8 bg-surface text-[11px] text-fg-dim font-mono select-none border-t border-border-muted">
      <span className="flex items-center gap-1.5">
        <span
          className="inline-block w-2 h-2 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
        {labels[processState] || processState}
      </span>

      {hasGit && gitBranch && (
        <>
          <span className="text-fg-faint">|</span>
          <span className="relative flex items-center gap-1.5">
            <button
              onClick={() => branchSelectorOpen ? closeBranchSelector() : openBranchSelector()}
              className="flex items-center gap-1 hover:text-fg transition-colors"
              title="Switch branch"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--color-tool-mcp)" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 3v12M18 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM18 9a9 9 0 01-9 9" />
              </svg>
              <span style={{ color: 'var(--color-tool-mcp)' }}>{gitBranch}</span>
            </button>
            {dirtyCount > 0 && (
              <span className="text-fg-muted">
                {gitAdded > 0 && <span style={{ color: 'var(--color-tool-write)' }}>+{gitAdded}</span>}
                {gitAdded > 0 && gitModified > 0 && ' '}
                {gitModified > 0 && <span style={{ color: 'var(--color-tool-edit)' }}>~{gitModified}</span>}
              </span>
            )}
            <BranchSelector />
          </span>
        </>
      )}

      {cwd && (
        <>
          <span className="text-fg-faint">|</span>
          <span className="truncate max-w-[200px]" title={cwd}>{cwd}</span>
        </>
      )}

      <span className="flex-1" />

      {/* Hide cost and session ID in guided mode */}
      {!isGuided && totalCost > 0 && (
        <span title="Session cost">${totalCost.toFixed(4)}</span>
      )}

      {!isGuided && sessionId && (
        <span className="text-fg-faint" title={sessionId}>
          {sessionId.slice(0, 8)}
        </span>
      )}
    </div>
  )
}
