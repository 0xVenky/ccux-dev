import { useState } from 'react'
import type { ToolUseBlock } from '../../types'
import { useArtifactStore, detectLanguage } from '../../stores/artifactStore'

const TOOL_COLORS: Record<string, string> = {
  Read: '#6bc5c5',
  Write: '#6ec99a',
  Edit: '#d4a856',
  Bash: '#c9895a',
  Grep: '#a78bfa',
  Glob: '#a78bfa',
  Agent: '#a78bfa',
}

const TOOL_ICONS: Record<string, string> = {
  Read: '\u2190',
  Write: '\u2192',
  Edit: '\u270E',
  Bash: '\u25B6',
  Grep: '\u2315',
  Glob: '\u2315',
}

const ARTIFACT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit'])

function getToolColor(name: string): string {
  return TOOL_COLORS[name] || '#5b9bd5'
}

function formatInput(name: string, input: Record<string, unknown>): string {
  if (name === 'Read' || name === 'Write' || name === 'Edit') return (input.file_path as string) || ''
  if (name === 'Bash') return (input.command as string) || ''
  if (name === 'Grep') return (input.pattern as string) || ''
  if (name === 'Glob') return (input.pattern as string) || ''
  const keys = Object.keys(input)
  if (keys.length === 0) return ''
  return `${keys[0]}: ${String(input[keys[0]]).slice(0, 80)}`
}

export function ToolCard({ block }: { block: ToolUseBlock }) {
  const [showResult, setShowResult] = useState(false)
  const openArtifact = useArtifactStore(s => s.openArtifact)
  const color = getToolColor(block.name)
  const summary = formatInput(block.name, block.input)
  const icon = TOOL_ICONS[block.name] || '\u2726'
  const hasResult = !!block.result
  const isArtifactTool = ARTIFACT_TOOLS.has(block.name)

  const handleArtifactClick = async () => {
    const filePath = block.input.file_path as string
    if (!filePath) return

    const language = detectLanguage(filePath)
    const result = await window.c4.readFile(filePath)

    if (block.name === 'Write') {
      const content = result.content || (block.input.content as string) || ''
      openArtifact({ path: filePath, content, language, type: 'code' })
    } else if (block.name === 'Edit') {
      const afterContent = result.content || ''
      const oldStr = (block.input.old_string as string) || ''
      const newStr = (block.input.new_string as string) || ''
      // Reconstruct "before" by reversing the edit in the current file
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
      // MultiEdit or unknown — show as code view
      const content = result.content || ''
      openArtifact({ path: filePath, content, language, type: 'code' })
    }
  }

  return (
    <div
      className={`rounded-lg border overflow-hidden my-1 text-xs${isArtifactTool ? ' cursor-pointer' : ''}`}
      style={{ borderColor: color + '30' }}
      onClick={isArtifactTool ? handleArtifactClick : undefined}
    >
      {/* Header */}
      <div
        className={`flex items-center gap-2 px-3 py-1.5${isArtifactTool ? ' hover:brightness-125 transition-[filter]' : ''}`}
        style={{ backgroundColor: color + '0A' }}
      >
        <span style={{ color }} className="font-mono text-sm">{icon}</span>
        <span style={{ color }} className="font-medium">{block.name}</span>
        {summary && (
          <span className="text-fg-muted truncate font-mono">{summary}</span>
        )}
        {hasResult && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowResult(!showResult) }}
            className="ml-auto text-fg-dim hover:text-fg-muted transition-colors shrink-0"
          >
            {showResult ? 'Hide' : 'Show'} result
          </button>
        )}
        {!hasResult && (
          <span className="ml-auto inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
        )}
      </div>

      {/* Result */}
      {showResult && block.result && (
        <div
          className={`px-3 py-2 border-t font-mono max-h-48 overflow-auto whitespace-pre-wrap ${
            block.result.is_error ? 'text-error bg-error/5' : 'text-fg-dim bg-surface'
          }`}
          style={{ borderColor: color + '20' }}
          onClick={(e) => e.stopPropagation()}
        >
          {block.result.content.slice(0, 5000)}
          {block.result.content.length > 5000 && '\n... (truncated)'}
        </div>
      )}
    </div>
  )
}
