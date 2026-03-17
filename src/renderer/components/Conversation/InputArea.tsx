import { useRef, useState, useCallback } from 'react'
import { useConversationStore } from '../../stores/conversationStore'

export function InputArea() {
  const [text, setText] = useState('')
  const taRef = useRef<HTMLTextAreaElement>(null)
  const pendingSend = useRef(false)
  const isStreaming = useConversationStore(s => s.isStreaming)
  const processState = useConversationStore(s => s.processState)
  const addUserMessage = useConversationStore(s => s.addUserMessage)

  const canSend = text.trim().length > 0 && !isStreaming && processState !== 'spawning'

  // Reset send guard when process returns to idle
  if (processState === 'idle' && !isStreaming) pendingSend.current = false

  const send = useCallback(() => {
    const prompt = text.trim()
    if (!prompt || !canSend || pendingSend.current) return
    pendingSend.current = true
    addUserMessage(prompt)
    window.c4.sendPrompt(prompt)
    setText('')
    if (taRef.current) {
      taRef.current.style.height = 'auto'
    }
  }, [text, canSend, addUserMessage])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      send()
    }
  }

  const handleInput = () => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'
  }

  return (
    <div className="shrink-0 border-t border-surface-active bg-bg px-4 py-3">
      <div className="max-w-3xl mx-auto flex items-end gap-2">
        <textarea
          ref={taRef}
          value={text}
          onChange={e => { setText(e.target.value); handleInput() }}
          onKeyDown={handleKeyDown}
          placeholder="Message Claude Code..."
          rows={1}
          className="flex-1 resize-none bg-surface rounded-xl px-4 py-2.5 text-sm text-fg placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40 transition-shadow"
          style={{ minHeight: 40, maxHeight: 200 }}
        />
        <button
          onClick={send}
          disabled={!canSend}
          className="shrink-0 w-9 h-9 rounded-xl bg-accent text-bg flex items-center justify-center disabled:opacity-30 hover:brightness-110 transition-all"
          title="Send (Cmd+Enter)"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  )
}
