import { useRef, useState, useCallback, useEffect } from 'react'
import { useConversationStore, type PermissionMode } from '../../stores/conversationStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useDashboardStore } from '../../stores/dashboardStore'

const PERMISSION_CYCLE: PermissionMode[] = ['default', 'acceptEdits', 'plan', 'zen']

const SUGGESTED_PROMPTS = [
  'What would you like to build?',
  'Analyze a file',
  'Help me write a document',
]

const SLASH_COMMANDS: Record<string, string> = {
  '/help': 'Show available commands',
  '/clear': 'Clear conversation and start fresh',
  '/cost': 'Show current session cost and token usage',
  '/model': 'Show current model',
  '/compact': 'Start a new session continuing from this one (fork)',
  '/dashboard': 'Open the analytics dashboard',
  '/settings': 'Open settings',
  '/cwd': 'Show or change the project directory',
}

interface Props {
  externalText?: string
  onExternalTextUsed?: () => void
}

export function InputArea({ externalText, onExternalTextUsed }: Props) {
  const [text, setText] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [slashSuggestions, setSlashSuggestions] = useState<string[]>([])
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const taRef = useRef<HTMLTextAreaElement>(null)
  const pendingSend = useRef(false)
  const isStreaming = useConversationStore(s => s.isStreaming)
  const processState = useConversationStore(s => s.processState)
  const addUserMessage = useConversationStore(s => s.addUserMessage)
  const addSystemMessage = useConversationStore(s => s.addSystemMessage)
  const messages = useConversationStore(s => s.messages)
  const mode = useSettingsStore(s => s.mode)
  const permissionMode = useConversationStore(s => s.permissionMode)
  const setPermissionMode = useConversationStore(s => s.setPermissionMode)
  const openSettings = useSettingsStore(s => s.openSettings)
  const openDashboard = useDashboardStore(s => s.open)
  const isGuided = mode === 'guided'

  // Focus textarea on new session (messages reset to empty)
  useEffect(() => {
    if (messages.length === 0) {
      setTimeout(() => taRef.current?.focus(), 0)
    }
  }, [messages.length])

  // Accept external text (from template selection)
  useEffect(() => {
    if (externalText && externalText !== text) {
      setText(externalText)
      onExternalTextUsed?.()
      setTimeout(() => taRef.current?.focus(), 0)
    }
  }, [externalText])

  // Show slash command suggestions
  useEffect(() => {
    const trimmed = text.trim()
    if (trimmed.startsWith('/') && !trimmed.includes(' ') && trimmed.length > 1) {
      const matches = Object.keys(SLASH_COMMANDS).filter(c => c.startsWith(trimmed))
      setSlashSuggestions(matches)
    } else if (trimmed === '/') {
      setSlashSuggestions(Object.keys(SLASH_COMMANDS))
    } else {
      setSlashSuggestions([])
    }
  }, [text])

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isStreaming && processState !== 'spawning'

  // Reset send guard when process returns to idle
  if (processState === 'idle' && !isStreaming) pendingSend.current = false

  const handleSlashCommand = useCallback((cmd: string): boolean => {
    const parts = cmd.split(/\s+/)
    const command = parts[0].toLowerCase()
    const store = useConversationStore.getState()

    switch (command) {
      case '/help': {
        const lines = Object.entries(SLASH_COMMANDS)
          .map(([cmd, desc]) => `**${cmd}** — ${desc}`)
          .join('\n')
        addSystemMessage(`**Available commands:**\n\n${lines}`)
        return true
      }
      case '/clear':
        window.c4.newSession()
        return true
      case '/cost': {
        const cost = store.totalCost
        const input = store.totalInputTokens
        const output = store.totalOutputTokens
        addSystemMessage(
          `**Session usage:**\n- Cost: $${cost.toFixed(4)}\n- Input tokens: ${input.toLocaleString()}\n- Output tokens: ${output.toLocaleString()}\n- Total: ${(input + output).toLocaleString()}`
        )
        return true
      }
      case '/model': {
        const model = store.model || 'Not set (will be assigned on first prompt)'
        addSystemMessage(`**Current model:** ${model}`)
        return true
      }
      case '/compact': {
        const sid = store.sessionId
        if (!sid) {
          addSystemMessage('No active session to compact. Send a message first.')
        } else {
          addSystemMessage('Forking session — continuing conversation in a new session with prior context.')
          // The next prompt will resume with --fork-session
          window.c4.newSession()
        }
        return true
      }
      case '/dashboard':
        openDashboard()
        return true
      case '/settings':
        openSettings()
        return true
      case '/cwd': {
        const cwd = store.cwd
        if (parts[1]) {
          // /cwd <path> not supported via text, use picker
          addSystemMessage(`Use the **Change** button in the empty state or right-click **New Session** to pick a directory.`)
        } else {
          addSystemMessage(`**Project directory:** ${cwd || '(not set)'}`)
        }
        return true
      }
      default:
        return false
    }
  }, [addSystemMessage, openDashboard, openSettings])

  const send = useCallback(() => {
    const prompt = text.trim()
    if ((!prompt && attachments.length === 0) || !canSend || pendingSend.current) return

    // Check for slash commands
    if (prompt.startsWith('/') && attachments.length === 0) {
      const handled = handleSlashCommand(prompt)
      if (handled) {
        setText('')
        setSlashSuggestions([])
        if (taRef.current) taRef.current.style.height = 'auto'
        return
      }
    }

    // Build full prompt with attachment references
    let fullPrompt = prompt
    if (attachments.length > 0) {
      const refs = attachments.map(a =>
        a.type === 'image'
          ? `[Attached image: ${a.path}]`
          : `[Attached file: ${a.path}]`
      ).join('\n')
      fullPrompt = refs + (prompt ? `\n\n${prompt}` : '\nPlease look at the attached files.')
    }

    pendingSend.current = true
    addUserMessage(fullPrompt)
    window.c4.sendPrompt(fullPrompt, permissionMode)
    setText('')
    setAttachments([])
    setSlashSuggestions([])
    if (taRef.current) {
      taRef.current.style.height = 'auto'
    }
  }, [text, attachments, canSend, permissionMode, addUserMessage, handleSlashCommand])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && isStreaming) {
      e.preventDefault()
      window.c4.killProcess()
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault()
      const i = PERMISSION_CYCLE.indexOf(permissionMode)
      setPermissionMode(PERMISSION_CYCLE[(i + 1) % PERMISSION_CYCLE.length])
    }
  }

  const handleInput = () => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'
  }

  const handleSuggestion = (prompt: string) => {
    setText(prompt)
    setTimeout(() => {
      taRef.current?.focus()
      handleInput()
    }, 0)
  }

  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items)
    const imageItem = items.find(i => i.type.startsWith('image/'))
    if (!imageItem) return

    e.preventDefault()
    const blob = imageItem.getAsFile()
    if (!blob) return

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const dataUrl = reader.result as string
          const b64 = dataUrl.split(',')[1]
          if (b64) resolve(b64)
          else reject(new Error('Empty base64 from FileReader'))
        }
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
      const attachment = await window.c4.saveClipboardImage(base64)
      setAttachments(prev => [...prev, attachment])
    } catch (err) {
      console.error('Failed to paste clipboard image:', err)
    }
  }, [])

  const handleAttachClick = useCallback(async () => {
    const picked = await window.c4.pickAttachments()
    if (picked.length > 0) {
      setAttachments(prev => [...prev, ...picked])
    }
  }, [])

  const removeAttachment = useCallback((index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index))
  }, [])

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = () => setIsDragging(false)

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return
    const paths = files.map(f => f.path).filter(Boolean)
    if (paths.length === 0) return

    const newAttachments: Attachment[] = paths.map(p => ({
      name: p.split('/').pop() || p,
      path: p,
      type: /\.(png|jpg|jpeg|gif|webp|bmp|svg)$/i.test(p) ? 'image' as const : 'file' as const,
    }))
    setAttachments(prev => [...prev, ...newAttachments])
    setTimeout(() => taRef.current?.focus(), 0)
  }

  const showSuggestions = isGuided && messages.length === 0 && !text.trim()

  return (
    <div className="shrink-0 border-t border-border-muted px-4 py-2">
      <div className="max-w-3xl mx-auto">
        {/* Suggested prompts in guided mode */}
        {showSuggestions && (
          <div className="flex gap-2 mb-2 flex-wrap">
            {SUGGESTED_PROMPTS.map(p => (
              <button
                key={p}
                onClick={() => handleSuggestion(p)}
                className="px-4 py-2 rounded-xl text-xs bg-surface border border-surface-active text-fg-muted hover:text-fg hover:border-accent/40 transition-colors"
              >
                {p}
              </button>
            ))}
          </div>
        )}

        <div
          className={`relative flex flex-col gap-2${isDragging ? ' ring-2 ring-accent/40 ring-dashed rounded-xl' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* Slash command suggestions */}
          {slashSuggestions.length > 0 && (
            <div className="absolute bottom-full left-0 mb-1 w-64 bg-surface border border-surface-active rounded-lg shadow-lg overflow-hidden z-20">
              {slashSuggestions.map(cmd => (
                <button
                  key={cmd}
                  onClick={() => { setText(cmd); setSlashSuggestions([]); taRef.current?.focus() }}
                  className="w-full text-left px-3 py-1.5 text-xs hover:bg-surface-hover transition-colors flex items-center gap-2"
                >
                  <span className="text-accent font-mono">{cmd}</span>
                  <span className="text-fg-dim">{SLASH_COMMANDS[cmd]}</span>
                </button>
              ))}
            </div>
          )}
          {isDragging && (
            <div className="absolute inset-0 flex items-center justify-center rounded-xl border-2 border-dashed border-accent/40 bg-accent/5 z-10 pointer-events-none">
              <span className="text-sm text-accent">Drop files here</span>
            </div>
          )}

          {/* Attachment chips */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-1">
              {attachments.map((a, i) => (
                <div
                  key={`${a.path}-${i}`}
                  className="flex items-center gap-1.5 bg-surface rounded-lg border border-border-muted px-2.5 py-1.5 text-xs text-fg-muted group"
                >
                  <span className="text-fg-dim">
                    {a.type === 'image' ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <circle cx="8.5" cy="8.5" r="1.5" />
                        <path d="M21 15l-5-5L5 21" />
                      </svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                        <path d="M14 2v6h6" />
                      </svg>
                    )}
                  </span>
                  <span className="truncate max-w-[150px]">{a.name}</span>
                  <button
                    onClick={() => removeAttachment(i)}
                    className="text-fg-faint hover:text-fg transition-colors ml-0.5"
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            {/* Textarea with attach button inside */}
            <div className="flex-1 relative bg-bg rounded-2xl focus-within:ring-2 focus-within:ring-accent/40 transition-shadow">
              <textarea
                ref={taRef}
                value={text}
                onChange={e => { setText(e.target.value); handleInput() }}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={isGuided ? 'Ask Claude anything...' : 'Message Claude Code...'}
                rows={1}
                className="w-full resize-none bg-transparent pl-4 pr-10 py-2.5 text-[13px] text-fg placeholder-fg-dim outline-none"
                style={{ minHeight: 36, maxHeight: 200 }}
              />
              <button
                onClick={handleAttachClick}
                className="absolute right-2 bottom-2 w-7 h-7 rounded-lg text-fg-faint hover:text-fg-dim hover:bg-surface-hover flex items-center justify-center transition-colors"
                title="Attach image or file"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                </svg>
              </button>
            </div>
            {isStreaming ? (
              <button
                onClick={() => window.c4.killProcess()}
                className="shrink-0 w-10 h-10 rounded-xl bg-error text-bg flex items-center justify-center hover:brightness-110 transition-all"
                title="Stop (Esc)"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                </svg>
              </button>
            ) : (
              <button
                onClick={send}
                disabled={!canSend}
                className="shrink-0 w-10 h-10 rounded-xl bg-accent text-bg flex items-center justify-center disabled:opacity-30 hover:brightness-110 transition-all"
                title="Send (Enter)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </button>
            )}
          </div>

          {/* Permission mode indicator — always visible to prevent layout shift */}
          <button
            onClick={() => {
              const i = PERMISSION_CYCLE.indexOf(permissionMode)
              setPermissionMode(PERMISSION_CYCLE[(i + 1) % PERMISSION_CYCLE.length])
            }}
            className="flex items-center gap-1 px-1 py-0.5 self-start cursor-pointer select-none transition-opacity hover:opacity-80"
            title="Shift+Tab to cycle permission mode"
          >
            {permissionMode === 'default' && (
              <span className="text-[10px] text-accent">
                {'⏵'} manually approve edits
              </span>
            )}
            {permissionMode === 'acceptEdits' && (
              <span className="text-[10px]" style={{ color: '#CC3333' }}>
                {'⏵⏵'} accept edits on
              </span>
            )}
            {permissionMode === 'plan' && (
              <span className="text-[10px]" style={{ color: '#66CC66' }}>
                {'⏸'} plan mode on
              </span>
            )}
            {permissionMode === 'zen' && (
              <span className="text-[10px]" style={{ color: '#ff6b6b' }}>
                {'⚡'} zen mode — all tools auto-approved
              </span>
            )}
            <span className="text-[9px] text-fg-faint ml-1">(shift+tab to cycle)</span>
          </button>
        </div>
      </div>
    </div>
  )
}
