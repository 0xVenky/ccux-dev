import { useState, useEffect, memo, useCallback } from 'react'
import type { ToolUseBlock } from '../../types'
import { useArtifactStore, detectLanguage } from '../../stores/artifactStore'
import { useConversationStore } from '../../stores/conversationStore'

const TOOL_CSS_VARS: Record<string, string> = {
  Read: 'var(--color-tool-read)',
  Write: 'var(--color-tool-write)',
  Edit: 'var(--color-tool-edit)',
  Bash: 'var(--color-tool-bash)',
  Grep: 'var(--color-tool-search)',
  Glob: 'var(--color-tool-search)',
  Agent: 'var(--color-tool-search)',
}

const TOOL_ICONS: Record<string, string> = {
  Read: '\u2190',
  Write: '\u2192',
  Edit: '\u270E',
  Bash: '\u25B6',
  Grep: '\u2315',
  Glob: '\u2315',
}

const CLICKABLE_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit'])
const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit'])

const PERMISSION_RE = /permission|denied|not allowed|unauthorized|forbidden/i
const SANDBOX_RE = /working director|sandbox|allowed director|restrict.*to.*director/i

function getToolColor(name: string): string {
  return TOOL_CSS_VARS[name] || 'var(--color-tool-mcp)'
}

function formatInput(name: string, input: Record<string, unknown>): string {
  if (name === 'Read' || name === 'Write' || name === 'Edit') return (input.file_path as string) || ''
  if (name === 'Bash') return (input.command as string) || ''
  if (name === 'Grep') return (input.pattern as string) || ''
  if (name === 'Glob') return (input.pattern as string) || ''
  if (name === 'Agent') return (input.description as string) || 'Sub-agent'
  const keys = Object.keys(input)
  if (keys.length === 0) return ''
  return `${keys[0]}: ${String(input[keys[0]]).slice(0, 80)}`
}

function getPermissionDescription(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case 'Read': return `Read ${input.file_path || 'a file'}`
    case 'Write': return `Write to ${input.file_path || 'a file'}`
    case 'Edit': return `Edit ${input.file_path || 'a file'}`
    case 'Bash': return `Run: ${(input.command as string)?.slice(0, 120) || 'a command'}`
    case 'Grep': return `Search file contents${input.pattern ? ` for "${input.pattern}"` : ''}`
    case 'Glob': return `Search for files matching "${input.pattern || '*'}"`
    case 'WebFetch': {
      try { return `Fetch ${new URL(input.url as string).hostname}` }
      catch { return 'Fetch a URL' }
    }
    case 'Agent': return `Launch agent: ${(input.description as string) || 'sub-agent'}`
    default: return `Use the ${name} tool`
  }
}

function useElapsed(active: boolean) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    if (!active) return
    setElapsed(0)
    const t = setInterval(() => setElapsed(e => e + 1), 1000)
    return () => clearInterval(t)
  }, [active])
  const m = Math.floor(elapsed / 60)
  const s = elapsed % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

export const ToolCard = memo(function ToolCard({ block }: { block: ToolUseBlock }) {
  const [showResult, setShowResult] = useState(false)
  const [applyState, setApplyState] = useState<'idle' | 'applying' | 'applied' | 'resuming' | 'error'>('idle')
  const openArtifact = useArtifactStore(s => s.openArtifact)

  // Permission state: check if this tool has a pending hook request
  const isPending = useConversationStore(
    useCallback(s => s.pendingPermissions.some(p => p.toolUseId === block.id), [block.id])
  )

  const color = getToolColor(block.name)
  const summary = formatInput(block.name, block.input)
  const icon = TOOL_ICONS[block.name] || '\u2726'
  const hasResult = !!block.result
  const isClickable = CLICKABLE_TOOLS.has(block.name) && !isPending
  const isPermissionError = hasResult && block.result!.is_error && PERMISSION_RE.test(block.result!.content) && !SANDBOX_RE.test(block.result!.content)
  const canApplyDirectly = FILE_WRITE_TOOLS.has(block.name)
  const isAgent = block.name === 'Agent'
  const agentRunning = isAgent && !hasResult
  const elapsedStr = useElapsed(agentRunning)

  const handleClick = async () => {
    const filePath = block.input.file_path as string
    if (!filePath) return

    const language = detectLanguage(filePath)

    if (block.name === 'Read') {
      const result = await window.c4.readFile(filePath)
      const content = result.content || block.result?.content || '(file not found)'
      openArtifact({ path: filePath, content, language, type: 'code' })
    } else if (block.name === 'Write') {
      const result = await window.c4.readFile(filePath)
      const content = result.content || (block.input.content as string) || ''
      openArtifact({ path: filePath, content, language, type: 'code' })
    } else if (block.name === 'Edit') {
      const result = await window.c4.readFile(filePath)
      const afterContent = result.content || ''
      const oldStr = (block.input.old_string as string) || ''
      const newStr = (block.input.new_string as string) || ''
      const idx = afterContent.indexOf(newStr)
      const beforeContent = idx !== -1
        ? afterContent.slice(0, idx) + oldStr + afterContent.slice(idx + newStr.length)
        : afterContent
      openArtifact({
        path: filePath,
        content: afterContent,
        language,
        type: 'diff',
        beforeContent,
        afterContent,
      })
    } else {
      const result = await window.c4.readFile(filePath)
      const content = result.content || ''
      openArtifact({ path: filePath, content, language, type: 'code' })
    }
  }

  // Preview the proposed changes in the artifact pane
  const handlePreview = async () => {
    const filePath = block.input.file_path as string
    if (!filePath) return
    const language = detectLanguage(filePath)

    if (block.name === 'Write') {
      const newContent = (block.input.content as string) || ''
      const existing = await window.c4.readFile(filePath)
      openArtifact({
        path: filePath,
        content: newContent,
        language,
        type: existing.content ? 'diff' : 'code',
        beforeContent: existing.content || '',
        afterContent: newContent,
      })
    } else if (block.name === 'Edit') {
      const oldStr = (block.input.old_string as string) || ''
      const newStr = (block.input.new_string as string) || ''
      const existing = await window.c4.readFile(filePath)
      const beforeContent = existing.content || ''
      const afterContent = beforeContent.replace(oldStr, newStr)
      openArtifact({
        path: filePath,
        content: afterContent,
        language,
        type: 'diff',
        beforeContent,
        afterContent,
      })
    }
  }

  // Apply the file operation directly via CCUX (bypasses CC permissions)
  const handleApplyDirectly = useCallback(async () => {
    const filePath = block.input.file_path as string
    if (!filePath) return

    setApplyState('applying')
    try {
      if (block.name === 'Write') {
        const content = block.input.content as string
        if (content == null) throw new Error('No content to write')
        const result = await window.c4.writeFile(filePath, content)
        if (!result.ok) throw new Error(result.error || 'Write failed')
      } else if (block.name === 'Edit') {
        const oldStr = block.input.old_string as string
        const newStr = block.input.new_string as string
        if (!oldStr && !newStr) throw new Error('No edit content')
        const { content, error } = await window.c4.readFile(filePath)
        if (error || content == null) throw new Error(error || 'Could not read file')
        const updated = content.replace(oldStr, newStr)
        if (updated === content && oldStr) throw new Error('Could not find text to replace')
        const result = await window.c4.writeFile(filePath, updated)
        if (!result.ok) throw new Error(result.error || 'Write failed')
      }
      setApplyState('applied')
    } catch (err) {
      console.error('[ToolCard:apply]', err)
      setApplyState('error')
    }
  }, [block])

  // ── Applied directly state ──
  if (applyState === 'applied' || applyState === 'resuming') {
    const oldStr = (block.input.old_string as string) || ''
    const newStr = (block.input.new_string as string) || ''
    const hasEditPreview = block.name === 'Edit' && (oldStr || newStr)

    return (
      <div
        className="rounded-lg border overflow-hidden my-1 text-xs"
        style={{
          borderColor: 'color-mix(in srgb, var(--color-success) 30%, transparent)',
          backgroundColor: 'color-mix(in srgb, var(--color-success) 4%, var(--color-surface))',
        }}
      >
        <div className="flex items-center gap-1.5 px-3 py-1.5">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--color-success)" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span style={{ color: 'var(--color-success)' }} className="font-medium">{block.name}</span>
          {summary && <span className="text-fg-muted truncate font-mono">{summary}</span>}
          {applyState === 'resuming' ? (
            <span className="ml-auto text-[11px] flex items-center gap-1.5 text-accent">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
              Resuming...
            </span>
          ) : (
            <span className="ml-auto text-[11px]" style={{ color: 'var(--color-success)' }}>Applied</span>
          )}
        </div>

        {/* Mini diff preview of what was applied */}
        {hasEditPreview && (
          <div
            className="px-3 py-1.5 border-t font-mono text-[11px] leading-relaxed max-h-28 overflow-y-auto"
            style={{ borderColor: 'color-mix(in srgb, var(--color-success) 15%, transparent)' }}
          >
            {oldStr && (
              <div className="text-error/70 whitespace-pre-wrap">
                {oldStr.split('\n').slice(0, 4).map((l, i) => <div key={i}>- {l}</div>)}
                {oldStr.split('\n').length > 4 && <div className="text-fg-dim">  ...{oldStr.split('\n').length - 4} more lines</div>}
              </div>
            )}
            {newStr && (
              <div className="text-success/70 whitespace-pre-wrap mt-0.5">
                {newStr.split('\n').slice(0, 4).map((l, i) => <div key={i}>+ {l}</div>)}
                {newStr.split('\n').length > 4 && <div className="text-fg-dim">  ...{newStr.split('\n').length - 4} more lines</div>}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  // ── Waiting for permission (hook holding response) ──
  if (isPending) {
    return (
      <div
        className="rounded-lg border overflow-hidden my-1 text-xs"
        style={{
          borderColor: '#f59e0b55',
          backgroundColor: 'color-mix(in srgb, #f59e0b 4%, var(--color-surface))',
        }}
      >
        <div
          className="flex items-center gap-1.5 px-3 py-1.5"
          style={{ backgroundColor: 'color-mix(in srgb, #f59e0b 8%, transparent)' }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="#f59e0b" stroke="none">
            <path d="M12 2L3 20h18L12 2zm0 4l6.9 12H5.1L12 6z" />
            <rect x="11" y="10" width="2" height="4" rx="0.5" />
            <rect x="11" y="15.5" width="2" height="2" rx="1" />
          </svg>
          <span style={{ color: '#f59e0b' }} className="font-medium">Waiting for permission</span>
          <span className="text-fg-muted mx-1">&middot;</span>
          <span style={{ color }} className="font-medium">{block.name}</span>
          {summary && <span className="text-fg-muted truncate font-mono ml-1">{summary}</span>}
          <span className="ml-auto inline-block w-1.5 h-1.5 rounded-full animate-pulse" style={{ backgroundColor: '#f59e0b' }} />
        </div>
      </div>
    )
  }

  // Historical permission errors render as normal tool cards below

  // ── Normal tool card (unchanged) ──
  return (
    <div
      className={`rounded-lg border overflow-hidden my-1 text-xs${isClickable ? ' cursor-pointer' : ''}`}
      style={{ borderColor: `color-mix(in srgb, ${color} 19%, transparent)` }}
      onClick={isClickable ? handleClick : undefined}
    >
      {/* Header */}
      <div
        className={`flex items-center gap-1.5 px-3 py-1.5${isClickable ? ' hover:brightness-125 transition-[filter]' : ''}`}
        style={{ backgroundColor: `color-mix(in srgb, ${color} 4%, transparent)` }}
      >
        <span style={{ color }} className="font-mono text-xs">{icon}</span>
        <span style={{ color }} className="font-medium">{block.name}</span>
        {summary && (
          <span className="text-fg-muted truncate font-mono">{summary}</span>
        )}
        {hasResult && (
          <>
            {block.result?.is_error && (
              <span className="ml-auto inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: '#f59e0b' }} />
            )}
            <button
              onClick={(e) => { e.stopPropagation(); setShowResult(!showResult) }}
              className={`${block.result?.is_error ? '' : 'ml-auto '}text-fg-dim hover:text-fg-muted transition-colors shrink-0`}
            >
              {showResult ? 'Hide' : 'Show'} result
            </button>
          </>
        )}
        {!hasResult && !agentRunning && (
          <span className="ml-auto inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
        )}
        {agentRunning && (
          <span className="ml-auto text-fg-dim tabular-nums">{elapsedStr}</span>
        )}
      </div>

      {/* Agent task details — always visible while running */}
      {isAgent && (block.input.prompt as string) && (
        <div
          className="px-3 py-2 border-t text-fg-dim"
          style={{ borderColor: `color-mix(in srgb, ${color} 10%, transparent)` }}
        >
          {agentRunning && (
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
              <span className="text-accent text-[11px] font-medium">Agent working...</span>
            </div>
          )}
          <pre className="text-[11px] font-mono whitespace-pre-wrap leading-relaxed max-h-24 overflow-y-auto text-fg-dim/80">
            {(block.input.prompt as string).slice(0, 500)}
            {(block.input.prompt as string).length > 500 && '...'}
          </pre>
        </div>
      )}

      {/* Result */}
      {showResult && block.result && (
        <div
          className={`px-3 py-1.5 border-t font-mono max-h-48 overflow-auto whitespace-pre-wrap ${
            block.result.is_error ? 'text-error bg-error/5' : 'text-fg-dim bg-surface'
          }`}
          style={{ borderColor: `color-mix(in srgb, ${color} 13%, transparent)` }}
          onClick={(e) => e.stopPropagation()}
        >
          {block.result.content.slice(0, 5000)}
          {block.result.content.length > 5000 && '\n... (truncated)'}
        </div>
      )}
    </div>
  )
})
