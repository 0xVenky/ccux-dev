import { useState, useCallback } from 'react'
import type { ToolUseBlock } from '../../types'
import { useArtifactStore, detectLanguage } from '../../stores/artifactStore'
import { useConversationStore } from '../../stores/conversationStore'

const FRIENDLY_VERBS: Record<string, string> = {
  Read: 'Reading file',
  Write: 'Creating file',
  Edit: 'Editing file',
  Bash: 'Running a command',
  Grep: 'Searching files',
  Glob: 'Searching files',
  Agent: 'Working on task',
  WebSearch: 'Searching the web',
  WebFetch: 'Fetching page',
}

const FRIENDLY_ICONS: Record<string, string> = {
  Read: '\uD83D\uDCC4',
  Write: '\u270F\uFE0F',
  Edit: '\u270F\uFE0F',
  Bash: '\u2699\uFE0F',
  Grep: '\uD83D\uDD0D',
  Glob: '\uD83D\uDD0D',
  Agent: '\uD83E\uDD16',
  WebSearch: '\uD83C\uDF10',
  WebFetch: '\uD83C\uDF10',
}

function getFileName(path: string): string {
  const parts = path.split('/')
  return parts[parts.length - 1] || path
}

function getFriendlyVerb(name: string): string {
  return FRIENDLY_VERBS[name] || `Using ${name}`
}

function getFriendlyIcon(name: string): string {
  return FRIENDLY_ICONS[name] || '\u2726'
}

function getSubtitle(name: string, input: Record<string, unknown>): string {
  if (name === 'Read' || name === 'Write' || name === 'Edit') {
    const fp = input.file_path as string
    return fp ? getFileName(fp) : ''
  }
  if (name === 'Bash') return '' // Hidden by default
  if (name === 'Grep' || name === 'Glob') return (input.pattern as string) || ''
  return ''
}

function getResultSummary(name: string, result: { content: string; is_error: boolean }): string {
  if (result.is_error) {
    const msg = result.content.slice(0, 100)
    return msg.length < result.content.length ? msg + '...' : msg
  }
  if (name === 'Bash') {
    const lines = result.content.split('\n').filter(l => l.trim())
    if (lines.length <= 2) return lines.join('\n')
    return `${lines.length} lines of output`
  }
  return ''
}

function getFriendlyPermissionText(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case 'Read': return `Claude wants to read "${getFileName((input.file_path as string) || 'a file')}".`
    case 'Write': return `Claude wants to create or update "${getFileName((input.file_path as string) || 'a file')}".`
    case 'Edit': return `Claude wants to make changes to "${getFileName((input.file_path as string) || 'a file')}".`
    case 'Bash': {
      const cmd = (input.command as string)?.slice(0, 80) || 'a command'
      return `Claude wants to run a terminal command: ${cmd}`
    }
    case 'Grep':
    case 'Glob': return 'Claude wants to search through your files.'
    case 'WebFetch': return 'Claude wants to fetch a webpage.'
    default: return `Claude wants to use the ${name} tool.`
  }
}

const CLICKABLE_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit'])

const PERMISSION_RE = /permission|denied|not allowed|unauthorized|forbidden/i
const SANDBOX_RE = /working director|sandbox|allowed director|restrict.*to.*director/i

const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit'])

export function GuidedToolCard({ block }: { block: ToolUseBlock }) {
  const [showDetails, setShowDetails] = useState(false)
  const [applyState, setApplyState] = useState<'idle' | 'applying' | 'applied' | 'error'>('idle')
  const openArtifact = useArtifactStore(s => s.openArtifact)

  // Permission state: check if this tool has a pending hook request
  const isPending = useConversationStore(
    useCallback(s => s.pendingPermissions.some(p => p.toolUseId === block.id), [block.id])
  )

  const hasResult = !!block.result
  const isDone = hasResult
  const isError = block.result?.is_error ?? false
  const verb = getFriendlyVerb(block.name)
  const icon = getFriendlyIcon(block.name)
  const subtitle = getSubtitle(block.name, block.input)
  const isClickable = CLICKABLE_TOOLS.has(block.name) && !isPending
  const isPermissionError = hasResult && isError && PERMISSION_RE.test(block.result!.content) && !SANDBOX_RE.test(block.result!.content)
  const canApplyDirectly = FILE_WRITE_TOOLS.has(block.name)

  // Apply file operation directly via CCUX (bypasses CC permissions)
  const handleApplyDirectly = useCallback(async () => {
    const filePath = block.input.file_path as string
    if (!filePath) return
    setApplyState('applying')
    try {
      if (block.name === 'Write') {
        const content = block.input.content as string
        if (content == null) throw new Error('No content')
        const result = await window.c4.writeFile(filePath, content)
        if (!result.ok) throw new Error(result.error || 'Failed')
      } else if (block.name === 'Edit') {
        const oldStr = block.input.old_string as string
        const newStr = block.input.new_string as string
        const { content, error } = await window.c4.readFile(filePath)
        if (error || content == null) throw new Error(error || 'Could not read')
        const updated = content.replace(oldStr, newStr)
        if (updated === content && oldStr) throw new Error('Could not find text to replace')
        const result = await window.c4.writeFile(filePath, updated)
        if (!result.ok) throw new Error(result.error || 'Failed')
      }
      setApplyState('applied')
    } catch (err) {
      console.error('[GuidedToolCard:apply]', err)
      setApplyState('error')
    }
  }, [block])

  const handleClick = async () => {
    if (!isClickable) return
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
      openArtifact({ path: filePath, content: afterContent, language, type: 'diff', beforeContent, afterContent })
    } else {
      const result = await window.c4.readFile(filePath)
      openArtifact({ path: filePath, content: result.content || '', language, type: 'code' })
    }
  }

  // ── Applied directly state ──
  if (applyState === 'applied') {
    return (
      <div
        className="rounded-xl border overflow-hidden my-2"
        style={{
          borderColor: 'color-mix(in srgb, var(--color-success) 30%, transparent)',
          backgroundColor: 'color-mix(in srgb, var(--color-success) 4%, var(--color-surface))',
        }}
      >
        <div className="px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="text-base">{icon}</span>
            <span className="text-sm text-fg">{verb.replace('...', '')}</span>
            <span className="ml-auto text-xs flex items-center gap-1" style={{ color: 'var(--color-success)' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
              Applied
            </span>
          </div>
          {subtitle && <div className="text-xs text-fg-muted font-mono pl-7 mt-1">{subtitle}</div>}
        </div>
      </div>
    )
  }

  // ── Permission Required (guided-friendly) ──
  if (isPending) {
    return (
      <div
        className="rounded-xl border overflow-hidden my-2"
        style={{
          borderColor: '#f59e0b55',
          backgroundColor: 'color-mix(in srgb, #f59e0b 4%, var(--color-surface))',
        }}
      >
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-base">{icon}</span>
            <span className="text-sm text-fg font-medium">{verb}</span>
            <span className="ml-auto px-2 py-0.5 rounded-full text-[10px] font-medium" style={{ backgroundColor: '#f59e0b22', color: '#f59e0b' }}>
              Needs permission
            </span>
          </div>

          {subtitle && (
            <div className="text-xs text-fg-muted font-mono pl-7">{subtitle}</div>
          )}

          <div className="pl-7 text-xs text-fg-muted leading-relaxed">
            {getFriendlyPermissionText(block.name, block.input)}
          </div>

          {/* Action buttons — file ops get Apply, non-file ops get Allow */}
          <div className="flex items-center gap-2 pl-7 pt-1">
            <span className="text-xs text-fg-dim">Respond in the permission bar below</span>
          </div>

          {applyState === 'error' && (
            <div className="pl-7 text-xs text-error">
              Could not apply. You can try again or ask Claude to use a different approach.
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── Approved, pending restart ──
  // Historical permission errors (resolved) just render as normal guided tool cards below

  // ── Normal guided tool card ──
  return (
    <div
      className={`rounded-xl border border-surface-active overflow-hidden my-2 bg-surface${isClickable ? ' cursor-pointer' : ''}`}
      onClick={isClickable ? handleClick : undefined}
    >
      <div className="px-5 py-3.5 space-y-1">
        {/* Status line */}
        <div className="flex items-center gap-2">
          <span className="text-base">{icon}</span>
          <span className="text-sm text-fg">
            {isDone ? verb.replace('...', '') : verb + '...'}
          </span>
          <span className="ml-auto">
            {isDone && !isError && (
              <span className="text-xs text-tool-write flex items-center gap-1">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                Done
              </span>
            )}
            {isDone && isError && (
              <span className="text-xs text-error flex items-center gap-1">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" d="M18 6L6 18M6 6l12 12" />
                </svg>
                Error
              </span>
            )}
            {!isDone && (
              <span className="inline-block w-2 h-2 rounded-full bg-accent animate-pulse" />
            )}
          </span>
        </div>

        {/* Subtitle */}
        {subtitle && (
          <div className="text-xs text-fg-muted font-mono pl-7">{subtitle}</div>
        )}

        {/* Error summary */}
        {isError && block.result && (
          <div className="text-xs text-error/80 pl-7 mt-1">
            {getResultSummary(block.name, block.result)}
          </div>
        )}
      </div>

      {/* Show details toggle */}
      {hasResult && (
        <div className="border-t border-surface-active">
          <button
            onClick={(e) => { e.stopPropagation(); setShowDetails(!showDetails) }}
            className="w-full px-4 py-1.5 text-xs text-fg-dim hover:text-fg-muted hover:bg-surface-hover transition-colors text-left"
          >
            {showDetails ? 'Hide details' : 'Show details'}
          </button>
          {showDetails && (
            <div
              className="px-4 py-2 text-xs font-mono text-fg-dim max-h-48 overflow-auto whitespace-pre-wrap bg-bg"
              onClick={(e) => e.stopPropagation()}
            >
              {block.name === 'Bash' && block.input.command && (
                <div className="text-fg-muted mb-2">$ {block.input.command as string}</div>
              )}
              {block.result!.content.slice(0, 5000)}
              {block.result!.content.length > 5000 && '\n... (truncated)'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
