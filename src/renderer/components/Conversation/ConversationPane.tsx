import { useRef, useEffect } from 'react'
import { useConversationStore } from '../../stores/conversationStore'
import { MessageBubble } from './MessageBubble'
import { StreamingIndicator } from './StreamingIndicator'

export function ConversationPane() {
  const messages = useConversationStore(s => s.messages)
  const streamingBlocks = useConversationStore(s => s.streamingBlocks)
  const isStreaming = useConversationStore(s => s.isStreaming)
  const scrollRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const autoScroll = useRef(true)

  useEffect(() => {
    if (autoScroll.current) {
      endRef.current?.scrollIntoView({ behavior: 'instant' })
    }
  }, [messages, streamingBlocks])

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    autoScroll.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100
  }

  const empty = messages.length === 0 && streamingBlocks.length === 0

  return (
    <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto px-4 py-6">
        {empty && (
          <div className="flex flex-col items-center justify-center h-full min-h-[40vh] text-fg-dim">
            <div className="text-4xl mb-3 opacity-30">C4</div>
            <p className="text-sm">Send a message to start a conversation with Claude Code</p>
          </div>
        )}

        <div className="space-y-4">
          {messages.map(msg => (
            <MessageBubble key={msg.id} message={msg} />
          ))}

          {streamingBlocks.length > 0 && (
            <StreamingIndicator blocks={streamingBlocks} />
          )}

          {isStreaming && streamingBlocks.length === 0 && (
            <div className="flex items-center gap-2 text-fg-dim text-sm py-2">
              <span className="inline-block w-2 h-2 rounded-full bg-accent animate-pulse" />
              Thinking...
            </div>
          )}
        </div>

        <div ref={endRef} />
      </div>
    </div>
  )
}
