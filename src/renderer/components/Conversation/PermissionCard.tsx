import { useEffect, useCallback, useState, useRef } from 'react'
import { useConversationStore } from '../../stores/conversationStore'
import { useSettingsStore } from '../../stores/settingsStore'

/**
 * Sticky permission banner rendered above InputArea.
 * Shows pending PreToolUse hook requests that need user approval.
 * Auto-denies after 60 seconds if user doesn't respond.
 */

const TIMEOUT_SECONDS = 60

function formatToolSummary(name: string, input: Record<string, unknown>): string {
  if (name === 'Bash') return (input.command as string)?.slice(0, 80) || 'a command'
  if (name === 'Read' || name === 'Write' || name === 'Edit') {
    const fp = (input.file_path as string) || ''
    return fp.split('/').pop() || fp || 'a file'
  }
  if (name === 'Grep' || name === 'Glob') return (input.pattern as string)?.slice(0, 60) || 'files'
  return ''
}

const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit'])

/** Short two-tone chime via Web Audio API — no audio files needed */
function playPermissionChime() {
  try {
    const ctx = new AudioContext()
    const now = ctx.currentTime

    // First tone: 880 Hz for 80ms
    const osc1 = ctx.createOscillator()
    const gain1 = ctx.createGain()
    osc1.type = 'sine'
    osc1.frequency.value = 880
    gain1.gain.setValueAtTime(0.15, now)
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    osc1.connect(gain1).connect(ctx.destination)
    osc1.start(now)
    osc1.stop(now + 0.08)

    // Second tone: 1174 Hz (D6) at +100ms for 120ms — rising interval feels like "attention"
    const osc2 = ctx.createOscillator()
    const gain2 = ctx.createGain()
    osc2.type = 'sine'
    osc2.frequency.value = 1174
    gain2.gain.setValueAtTime(0.15, now + 0.1)
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
    osc2.connect(gain2).connect(ctx.destination)
    osc2.start(now + 0.1)
    osc2.stop(now + 0.22)

    // Clean up context after sound finishes
    setTimeout(() => ctx.close(), 300)
  } catch {
    // Audio not available — silently skip
  }
}

export function PermissionCard() {
  const pending = useConversationStore(s => s.pendingPermissions)
  const resolve = useConversationStore(s => s.resolvePermission)
  const resolveAll = useConversationStore(s => s.resolveAllPermissions)
  const soundEnabled = useSettingsStore(s => s.soundEnabled)

  // 60-second countdown timer
  const [secondsLeft, setSecondsLeft] = useState(TIMEOUT_SECONDS)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pendingRef = useRef(pending)
  pendingRef.current = pending
  const prevPendingCount = useRef(0)

  // Play chime when permissions first appear (0 → >0 transition)
  useEffect(() => {
    if (prevPendingCount.current === 0 && pending.length > 0 && soundEnabled) {
      playPermissionChime()
    }
    prevPendingCount.current = pending.length
  }, [pending.length, soundEnabled])

  // Reset timer when pending permissions change
  useEffect(() => {
    if (pending.length === 0) {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
      setSecondsLeft(TIMEOUT_SECONDS)
      return
    }

    setSecondsLeft(TIMEOUT_SECONDS)
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current)
          timerRef.current = null
          // Auto-deny all pending
          const perms = pendingRef.current
          for (const perm of [...perms]) {
            resolve(perm.requestId, 'deny', false)
          }
          return TIMEOUT_SECONDS
        }
        return prev - 1
      })
    }, 1000)

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [pending.length, resolve])

  // Esc to deny the first pending permission
  useEffect(() => {
    if (pending.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        resolve(pending[0].requestId, 'deny', false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pending, resolve])

  // Apply file operation directly via CCUX, then approve the hook
  const handleApply = useCallback(async (requestId: string, toolName: string, input: Record<string, unknown>) => {
    const filePath = input.file_path as string
    if (!filePath) return
    try {
      if (toolName === 'Write') {
        const content = input.content as string
        if (content == null) return
        const result = await window.c4.writeFile(filePath, content)
        if (!result.ok) return
      } else if (toolName === 'Edit') {
        const oldStr = input.old_string as string
        const newStr = input.new_string as string
        const { content, error } = await window.c4.readFile(filePath)
        if (error || content == null) return
        const updated = content.replace(oldStr, newStr)
        if (updated === content && oldStr) return
        const result = await window.c4.writeFile(filePath, updated)
        if (!result.ok) return
      }
      // Approve the hook so CC records the tool result (idempotent write)
      resolve(requestId, 'allow', false)
    } catch (err) {
      console.error('[PermissionCard:apply]', err)
    }
  }, [resolve])

  if (pending.length === 0) return null

  return (
    <div className="shrink-0 border-t" style={{ borderColor: '#f59e0b44' }}>
      <div className="max-w-3xl mx-auto px-4 py-2.5 space-y-2">
        {/* Per-tool rows */}
        {pending.map(perm => (
          <div key={perm.requestId} className="flex items-center gap-2 text-xs">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="#f59e0b" stroke="none" className="shrink-0">
              <path d="M12 2L3 20h18L12 2zm0 4l6.9 12H5.1L12 6z" />
              <rect x="11" y="10" width="2" height="4" rx="0.5" />
              <rect x="11" y="15.5" width="2" height="2" rx="1" />
            </svg>
            <span className="font-medium text-fg">{perm.toolName}</span>
            <span className="text-fg-muted truncate flex-1 font-mono text-[11px]">
              {formatToolSummary(perm.toolName, perm.toolInput)}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => resolve(perm.requestId, 'deny', false)}
                className="px-2.5 py-1 rounded text-[11px] font-medium text-fg-muted hover:text-fg transition-colors"
                title="Skip this tool — Claude will find another approach"
              >
                Deny
              </button>

              {FILE_WRITE_TOOLS.has(perm.toolName) ? (
                <button
                  onClick={() => handleApply(perm.requestId, perm.toolName, perm.toolInput)}
                  className="px-2.5 py-1 rounded text-[11px] font-medium transition-colors"
                  style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-bg-deep)' }}
                  title="Apply this edit directly — instant, no token cost"
                >
                  Apply edit
                </button>
              ) : (
                <>
                  <button
                    onClick={() => resolve(perm.requestId, 'allow', false)}
                    className="px-2.5 py-1 rounded text-[11px] font-medium transition-colors"
                    style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-bg-deep)' }}
                    title="Approve for this turn only — will ask again next time"
                  >
                    Allow once
                  </button>
                  <button
                    onClick={() => resolve(perm.requestId, 'allow', true)}
                    className="px-2.5 py-1 rounded text-[11px] font-medium transition-colors border"
                    style={{ borderColor: 'var(--color-accent)', color: 'var(--color-accent)' }}
                    title="Always allow this tool (persisted across sessions)"
                  >
                    Always allow
                  </button>
                </>
              )}
            </div>
          </div>
        ))}

        {/* Batch actions for multiple permissions */}
        {pending.length > 1 && (
          <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: '#f59e0b22' }}>
            <span className="text-[11px] text-fg-dim">
              {pending.length} tools need permission
              <span className="ml-2 text-fg-faint">Esc to deny</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => resolveAll('deny', false)}
                className="px-2.5 py-1 rounded text-[11px] font-medium text-fg-muted hover:text-fg transition-colors"
                title="Deny all pending tools"
              >
                Deny all
              </button>
              <button
                onClick={() => resolveAll('allow', false)}
                className="px-2.5 py-1 rounded text-[11px] font-medium transition-colors"
                style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-bg-deep)' }}
                title="Approve all pending tools for this turn only"
              >
                Allow all once
              </button>
              <button
                onClick={() => resolveAll('allow', true)}
                className="px-2.5 py-1 rounded text-[11px] font-medium transition-colors border"
                style={{ borderColor: 'var(--color-accent)', color: 'var(--color-accent)' }}
                title="Always allow all pending tools (persisted across sessions)"
              >
                Always allow all
              </button>
            </div>
          </div>
        )}

        {/* Countdown + hint */}
        <div className="flex items-center justify-between text-[10px] text-fg-faint">
          <span>Esc to deny</span>
          <span className={secondsLeft <= 10 ? 'text-error font-medium' : ''}>
            Auto-deny in {secondsLeft}s
          </span>
        </div>
      </div>
    </div>
  )
}
