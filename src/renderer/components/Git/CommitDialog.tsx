import { useState, useEffect, useCallback } from 'react'
import { useGitStore } from '../../stores/gitStore'
import { useConversationStore } from '../../stores/conversationStore'

interface FileEntry {
  path: string
  status: string
  staged: boolean
  selected: boolean
}

export function CommitDialog() {
  const isOpen = useGitStore(s => s.commitDialogOpen)
  const close = useGitStore(s => s.closeCommitDialog)
  const branch = useGitStore(s => s.branch)
  const refresh = useGitStore(s => s.refresh)

  const [files, setFiles] = useState<FileEntry[]>([])
  const [message, setMessage] = useState('')
  const [pushAfter, setPushAfter] = useState(false)
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const addUserMessage = useConversationStore(s => s.addUserMessage)
  const isStreaming = useConversationStore(s => s.isStreaming)

  // Load file statuses when dialog opens
  useEffect(() => {
    if (!isOpen) return
    setMessage('')
    setError(null)
    setLoading(false)
    window.c4.gitFileStatuses().then(statuses => {
      setFiles(statuses.map(f => ({ ...f, selected: true })))
    })
  }, [isOpen])

  const toggleFile = (path: string) => {
    setFiles(fs => fs.map(f => f.path === path ? { ...f, selected: !f.selected } : f))
  }

  const toggleAll = () => {
    const allSelected = files.every(f => f.selected)
    setFiles(fs => fs.map(f => ({ ...f, selected: !allSelected })))
  }

  const selectedFiles = files.filter(f => f.selected)

  const handleGenerateMessage = useCallback(async () => {
    if (isStreaming || generating) return
    setGenerating(true)
    try {
      const diff = await window.c4.gitStagedDiff()
      const unstaged = await window.c4.gitUnstagedDiff()
      const fullDiff = diff || unstaged
      if (!fullDiff) {
        setError('No diff available to generate message from')
        setGenerating(false)
        return
      }
      const prompt = `Generate a concise conventional commit message for these changes. Use format: type(scope): description. Return ONLY the message, no explanation.\n\n\`\`\`diff\n${fullDiff.slice(0, 8000)}\n\`\`\``
      addUserMessage(prompt)
      window.c4.sendPrompt(prompt)
    } finally {
      setGenerating(false)
    }
  }, [isStreaming, generating, addUserMessage])

  const handleCommit = async () => {
    if (!message.trim() || selectedFiles.length === 0) return
    setLoading(true)
    setError(null)

    const result = await window.c4.gitCommit({
      message: message.trim(),
      files: selectedFiles.map(f => f.path),
    })

    if (!result.ok) {
      setError(result.error || 'Commit failed')
      setLoading(false)
      return
    }

    if (pushAfter) {
      const pushResult = await window.c4.gitPush()
      if (!pushResult.ok) {
        setError(`Committed but push failed: ${pushResult.error}`)
        setLoading(false)
        refresh()
        return
      }
    }

    setLoading(false)
    refresh()
    close()
  }

  // Escape to close
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, close])

  if (!isOpen) return null

  const statusIcons: Record<string, string> = {
    new: '+',
    modified: '~',
    deleted: '-',
    staged: '●',
  }

  const statusColors: Record<string, string> = {
    new: 'var(--color-tool-write)',
    modified: 'var(--color-tool-edit)',
    deleted: 'var(--color-error)',
    staged: 'var(--color-tool-read)',
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={close}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-lg" />
      <div
        className="relative w-[480px] max-h-[80vh] flex flex-col rounded-2xl border border-border bg-surface shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <span className="text-sm font-medium text-fg">Commit</span>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-tool-mcp/15 text-tool-mcp">
            {branch}
          </span>
          <button onClick={close} className="ml-auto text-fg-dim hover:text-fg text-lg leading-none px-1">×</button>
        </div>

        {/* File list */}
        <div className="flex-1 overflow-y-auto max-h-48 border-b border-border">
          {files.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-fg-dim">No changed files</div>
          ) : (
            <>
              <button
                onClick={toggleAll}
                className="w-full text-left px-4 py-1.5 text-[11px] text-fg-dim hover:text-fg-muted hover:bg-surface-hover transition-colors"
              >
                {files.every(f => f.selected) ? 'Deselect all' : 'Select all'}
              </button>
              {files.map(f => (
                <label
                  key={f.path}
                  className="flex items-center gap-2 px-4 py-1.5 hover:bg-surface-hover cursor-pointer transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={f.selected}
                    onChange={() => toggleFile(f.path)}
                    className="accent-accent"
                  />
                  <span
                    className="text-xs font-mono shrink-0"
                    style={{ color: statusColors[f.status] || 'var(--color-fg-muted)' }}
                  >
                    {statusIcons[f.status] || '?'}
                  </span>
                  <span className="text-xs text-fg-muted font-mono truncate">{f.path}</span>
                </label>
              ))}
            </>
          )}
        </div>

        {/* Commit message */}
        <div className="px-4 py-3">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs text-fg-dim">Message</span>
            <button
              onClick={handleGenerateMessage}
              disabled={generating || isStreaming}
              className="ml-auto text-[11px] px-2 py-0.5 rounded bg-accent/15 text-accent hover:bg-accent/25 disabled:opacity-40 transition-colors"
            >
              {generating ? 'Generating...' : 'Generate with Claude'}
            </button>
          </div>
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="type(scope): description"
            rows={3}
            className="w-full resize-none bg-surface rounded-lg px-3 py-2 text-sm text-fg font-mono placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40 transition-shadow"
          />
        </div>

        {/* Error */}
        {error && (
          <div className="px-4 pb-2 text-xs text-error">{error}</div>
        )}

        {/* Footer */}
        <div className="flex items-center gap-3 px-4 py-3 border-t border-border">
          <label className="flex items-center gap-1.5 text-xs text-fg-dim cursor-pointer">
            <input
              type="checkbox"
              checked={pushAfter}
              onChange={e => setPushAfter(e.target.checked)}
              className="accent-accent"
            />
            Push after commit
          </label>
          <span className="flex-1" />
          <button
            onClick={close}
            className="text-xs px-3 py-1.5 rounded border border-border text-fg-muted hover:bg-surface-hover transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleCommit}
            disabled={!message.trim() || selectedFiles.length === 0 || loading}
            className="text-xs px-3 py-1.5 rounded bg-accent text-bg font-medium disabled:opacity-40 hover:brightness-110 transition-all"
          >
            {loading ? 'Committing...' : `Commit ${selectedFiles.length} file${selectedFiles.length !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}
