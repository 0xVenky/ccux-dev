import { marked } from 'marked'
import type { Message } from '../../types'
import { ThinkingBlock } from './ThinkingBlock'
import { ToolCard } from './ToolCard'
import { CostLine } from './CostLine'

marked.setOptions({ breaks: true })

function renderMarkdown(text: string): string {
  return marked.parse(text) as string
}

function UserBubble({ message }: { message: Message }) {
  const text = message.blocks[0]?.type === 'text' ? message.blocks[0].text : ''
  return (
    <div className="flex justify-end">
      <div className="max-w-[80%] bg-accent/12 text-fg rounded-2xl rounded-br-md px-4 py-2.5 text-sm">
        <div className="whitespace-pre-wrap">{text}</div>
      </div>
    </div>
  )
}

function AssistantMessage({ message }: { message: Message }) {
  return (
    <div className="space-y-2">
      {message.blocks.map((block, i) => {
        if (block.type === 'thinking') {
          return <ThinkingBlock key={i} text={block.thinking} />
        }
        if (block.type === 'tool_use') {
          return <ToolCard key={i} block={block} />
        }
        if (block.type === 'text') {
          return (
            <div
              key={i}
              className="md-content text-sm leading-relaxed text-fg"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(block.text) }}
            />
          )
        }
        return null
      })}
      {message.usage && <CostLine usage={message.usage} />}
    </div>
  )
}

export function MessageBubble({ message }: { message: Message }) {
  return message.role === 'user'
    ? <UserBubble message={message} />
    : <AssistantMessage message={message} />
}
