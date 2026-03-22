import type { StreamingBlock } from '../../types'
import { useSettingsStore } from '../../stores/settingsStore'

const FRIENDLY_VERBS: Record<string, string> = {
  Read: 'Reading file',
  Write: 'Creating file',
  Edit: 'Editing file',
  Bash: 'Running a command',
  Grep: 'Searching files',
  Glob: 'Searching files',
  Agent: 'Working on task',
}

const FRIENDLY_ICONS: Record<string, string> = {
  Read: '\uD83D\uDCC4',
  Write: '\u270F\uFE0F',
  Edit: '\u270F\uFE0F',
  Bash: '\u2699\uFE0F',
  Grep: '\uD83D\uDD0D',
  Glob: '\uD83D\uDD0D',
  Agent: '\uD83E\uDD16',
}

function parseAgentDescription(toolInput: string): string | null {
  try {
    const parsed = JSON.parse(toolInput)
    return parsed.description || null
  } catch {
    // Input JSON may still be streaming in, try regex
    const m = toolInput.match(/"description"\s*:\s*"([^"]+)"/)
    return m ? m[1] : null
  }
}

function StreamingToolUse({ block }: { block: StreamingBlock }) {
  const isAgent = block.toolName === 'Agent'
  const agentDesc = isAgent && block.toolInput ? parseAgentDescription(block.toolInput) : null

  return (
    <div className="rounded-lg border border-surface-active overflow-hidden my-1 text-xs">
      <div className="flex items-center gap-1.5 px-3 py-1.5 bg-surface-hover/50">
        <span className="text-accent font-mono text-xs">{'\u2726'}</span>
        <span className="text-fg-muted font-medium">{block.toolName || 'Tool'}</span>
        {agentDesc && <span className="text-fg-dim font-mono truncate">{agentDesc}</span>}
        <span className="ml-auto inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
      </div>
    </div>
  )
}

function GuidedStreamingToolUse({ block }: { block: StreamingBlock }) {
  const name = block.toolName || 'Tool'
  const icon = FRIENDLY_ICONS[name] || '\u2726'
  const isAgent = name === 'Agent'
  const agentDesc = isAgent && block.toolInput ? parseAgentDescription(block.toolInput) : null
  const verb = isAgent && agentDesc ? `Agent: ${agentDesc}` : FRIENDLY_VERBS[name] || `Using ${name}`

  return (
    <div className="rounded-xl border border-surface-active overflow-hidden my-2 bg-surface">
      <div className="px-4 py-3 flex items-center gap-2">
        <span className="text-base">{icon}</span>
        <span className="text-sm text-fg">{verb}...</span>
        <span className="ml-auto inline-block w-2 h-2 rounded-full bg-accent animate-pulse" />
      </div>
    </div>
  )
}

export function StreamingIndicator({ blocks }: { blocks: StreamingBlock[] }) {
  const mode = useSettingsStore(s => s.mode)
  const isGuided = mode === 'guided'

  return (
    <div className="space-y-2">
      {blocks.map((block) => {
        if (block.type === 'thinking' && block.content) {
          // Hide thinking entirely in guided mode
          if (isGuided) return null
          return (
            <div key={block.index} className="border-l-2 border-accent/40 pl-3 my-1">
              <span className="text-xs text-accent/70 flex items-center gap-1.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                Thinking...
              </span>
              <pre className="mt-1 text-xs text-fg-dim font-mono whitespace-pre-wrap max-h-32 overflow-y-auto leading-relaxed">
                {block.content.slice(-500)}
              </pre>
            </div>
          )
        }

        if (block.type === 'text' && block.content) {
          return (
            <div key={block.index} className="text-[13px] leading-[22px] text-fg">
              <span className="whitespace-pre-wrap">{block.content}</span>
              <span className="streaming-cursor" />
            </div>
          )
        }

        if (block.type === 'tool_use') {
          return isGuided
            ? <GuidedStreamingToolUse key={block.index} block={block} />
            : <StreamingToolUse key={block.index} block={block} />
        }

        return null
      })}
    </div>
  )
}
