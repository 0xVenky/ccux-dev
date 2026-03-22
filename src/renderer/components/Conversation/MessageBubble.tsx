import { memo } from 'react'
import { marked } from 'marked'
import type { Message } from '../../types'
import { ThinkingBlock } from './ThinkingBlock'
import { ToolCard } from './ToolCard'
import { GuidedToolCard } from './GuidedToolCard'
import { CostLine } from './CostLine'
import { useSettingsStore } from '../../stores/settingsStore'

marked.setOptions({ breaks: true })

const markdownCache = new Map<string, string>()

function renderMarkdown(text: string): string {
  let html = markdownCache.get(text)
  if (!html) {
    html = marked.parse(text) as string
    markdownCache.set(text, html)
    if (markdownCache.size > 500) {
      const firstKey = markdownCache.keys().next().value!
      markdownCache.delete(firstKey)
    }
  }
  return html
}

const ATTACHMENT_RE = /^\[Attached (image|file): (.+)\]$/gm

function parseUserText(raw: string): { display: string; attachments: Array<{ type: string; name: string }> } {
  const attachments: Array<{ type: string; name: string }> = []
  let match: RegExpExecArray | null
  while ((match = ATTACHMENT_RE.exec(raw)) !== null) {
    attachments.push({ type: match[1], name: match[2].split('/').pop() || match[2] })
  }
  const display = raw.replace(ATTACHMENT_RE, '').replace(/^\n+/, '').trim()
  return { display, attachments }
}

const UserBubble = memo(function UserBubble({ message }: { message: Message }) {
  const raw = message.blocks[0]?.type === 'text' ? message.blocks[0].text : ''
  const { display, attachments } = parseUserText(raw)
  return (
    <div className="flex justify-end">
      <div className="max-w-[80%] bg-accent/10 text-fg rounded-2xl rounded-br-md px-4 py-2 text-[13px]">
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {attachments.map((a, i) => (
              <span key={i} className="inline-flex items-center gap-1 text-[11px] text-fg-muted bg-surface/50 rounded-md px-2 py-0.5">
                {a.type === 'image' ? (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                ) : (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                    <path d="M14 2v6h6" />
                  </svg>
                )}
                {a.name}
              </span>
            ))}
          </div>
        )}
        {display && <div className="whitespace-pre-wrap">{display}</div>}
      </div>
    </div>
  )
})

const AssistantMessage = memo(function AssistantMessage({ message }: { message: Message }) {
  const mode = useSettingsStore(s => s.mode)
  const isGuided = mode === 'guided'

  return (
    <div className="space-y-2">
      {message.blocks.map((block, i) => {
        if (block.type === 'thinking') {
          // Hide thinking blocks entirely in guided mode
          if (isGuided) return null
          return <ThinkingBlock key={i} text={block.thinking} />
        }
        if (block.type === 'tool_use') {
          return isGuided
            ? <GuidedToolCard key={i} block={block} />
            : <ToolCard key={i} block={block} />
        }
        if (block.type === 'text') {
          return (
            <div
              key={i}
              className="md-content text-[13px] leading-[22px] text-fg"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(block.text) }}
            />
          )
        }
        return null
      })}
      {/* Hide cost line in guided mode */}
      {!isGuided && message.usage && <CostLine usage={message.usage} />}
    </div>
  )
})

export const MessageBubble = memo(function MessageBubble({ message }: { message: Message }) {
  return message.role === 'user'
    ? <UserBubble message={message} />
    : <AssistantMessage message={message} />
})
