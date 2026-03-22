import { useRef, useEffect } from 'react'
import { useConversationStore } from '../../stores/conversationStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { MessageBubble } from './MessageBubble'
import { StreamingIndicator } from './StreamingIndicator'
import { TemplateGallery } from './TemplateGallery'
// PermissionCard is now rendered above InputArea (sticky), not in the scroll area

interface Props {
  onTemplateSelect?: (prompt: string) => void
}

function ProjectDirBadge() {
  const cwd = useConversationStore(s => s.cwd)
  const setCwd = useConversationStore(s => s.setCwd)

  const dirName = cwd ? cwd.split('/').pop() || cwd : null

  const handleChange = async () => {
    const dir = await window.c4.pickDirectory()
    if (dir) setCwd(dir)
  }

  return (
    <div className="flex items-center gap-2 mt-3">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="text-fg-dim shrink-0">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
      </svg>
      {cwd ? (
        <span className="text-xs text-fg-muted font-mono truncate max-w-[300px]" title={cwd}>{dirName}</span>
      ) : (
        <span className="text-xs text-fg-dim italic">No project selected</span>
      )}
      <button
        onClick={handleChange}
        className="text-xs text-accent hover:text-accent/80 transition-colors"
      >
        Change
      </button>
    </div>
  )
}

export function ConversationPane({ onTemplateSelect }: Props) {
  const messages = useConversationStore(s => s.messages)
  const streamingBlocks = useConversationStore(s => s.streamingBlocks)
  const isStreaming = useConversationStore(s => s.isStreaming)
  const mode = useSettingsStore(s => s.mode)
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
  const isGuided = mode === 'guided'

  return (
    <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto px-5 py-5">
        {empty && !isGuided && (
          <div className="flex flex-col items-center justify-center h-full min-h-[40vh] text-fg-dim">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 80" className="h-10 mb-3 opacity-50">
              <defs>
                <linearGradient id="ccux-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#6E56CF"/>
                  <stop offset="100%" stopColor="#E8593C"/>
                </linearGradient>
              </defs>
              <path d="M4 8L42 30L4 52" stroke="url(#ccux-grad)" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
              <line x1="12" y1="62" x2="46" y2="62" stroke="url(#ccux-grad)" strokeWidth="3.5" strokeLinecap="round" opacity="0.55"/>
              <text x="62" y="40" fontFamily="'JetBrains Mono','SF Mono','Fira Code',monospace" fontSize="36" fontWeight="700" fill="currentColor" letterSpacing="-2" dominantBaseline="central">ccux</text>
              <text x="62" y="66" fontFamily="'JetBrains Mono','SF Mono','Fira Code',monospace" fontSize="13" fill="currentColor" opacity="0.5" letterSpacing="4" dominantBaseline="central">.dev</text>
            </svg>
            <p className="text-sm">Send a message to start a conversation with Claude Code</p>
            <ProjectDirBadge />
          </div>
        )}

        {empty && isGuided && onTemplateSelect && (
          <>
            <TemplateGallery onSelectTemplate={onTemplateSelect} />
            <div className="flex justify-center mt-2">
              <ProjectDirBadge />
            </div>
          </>
        )}

        <div className="space-y-3">
          {messages.map(msg => (
            <MessageBubble key={msg.id} message={msg} />
          ))}

          {streamingBlocks.length > 0 && (
            <StreamingIndicator blocks={streamingBlocks} />
          )}

          {isStreaming && streamingBlocks.length === 0 && (
            <div className="flex items-center gap-2 text-fg-dim text-[13px] py-1">
              <span className="inline-block w-2 h-2 rounded-full bg-accent animate-pulse" />
              {isGuided ? 'Claude is working...' : 'Thinking...'}
            </div>
          )}
        </div>

        <div ref={endRef} />
      </div>
    </div>
  )
}
