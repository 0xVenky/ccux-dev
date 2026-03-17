import type { StreamingBlock } from '../../types'
import { ThinkingBlock } from './ThinkingBlock'

function StreamingToolUse({ block }: { block: StreamingBlock }) {
  return (
    <div className="rounded-lg border border-surface-active overflow-hidden my-1 text-xs">
      <div className="flex items-center gap-2 px-3 py-1.5 bg-surface-hover/50">
        <span className="text-accent font-mono text-sm">{'\u2726'}</span>
        <span className="text-fg-muted font-medium">{block.toolName || 'Tool'}</span>
        <span className="ml-auto inline-block w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
      </div>
    </div>
  )
}

export function StreamingIndicator({ blocks }: { blocks: StreamingBlock[] }) {
  return (
    <div className="space-y-2">
      {blocks.map((block) => {
        if (block.type === 'thinking' && block.content) {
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
            <div key={block.index} className="text-sm leading-relaxed text-fg">
              <span className="whitespace-pre-wrap">{block.content}</span>
              <span className="streaming-cursor" />
            </div>
          )
        }

        if (block.type === 'tool_use') {
          return <StreamingToolUse key={block.index} block={block} />
        }

        return null
      })}
    </div>
  )
}
