import { ChildProcess, spawn, execSync } from 'child_process'
import { EventEmitter } from 'events'
import { tmpdir, homedir } from 'os'
import { join } from 'path'
import { existsSync } from 'fs'
import { createStreamParser } from './stream-parser'

export type ProcessState = 'idle' | 'spawning' | 'streaming' | 'error'

/** Resolve the full path to the `claude` binary, handling packaged app PATH issues. */
export function resolveClaudePath(): string {
  // Common install locations for Claude Code CLI
  const candidates = [
    join(homedir(), '.npm-global', 'bin', 'claude'),
    join(homedir(), '.nvm', 'versions', 'node', 'current', 'bin', 'claude'),
    '/usr/local/bin/claude',
    '/opt/homebrew/bin/claude',
  ]
  // Check if shell knows where it is
  try {
    const shellPath = execSync('which claude', { encoding: 'utf-8', timeout: 3000 }).trim()
    if (shellPath) return shellPath
  } catch { /* not in PATH */ }
  // Try well-known locations
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  // Try NVM versions directory
  try {
    const nvmDir = join(homedir(), '.nvm', 'versions', 'node')
    if (existsSync(nvmDir)) {
      const shellResult = execSync(`ls -t "${nvmDir}" | head -1`, { encoding: 'utf-8', timeout: 3000 }).trim()
      if (shellResult) {
        const nvmPath = join(nvmDir, shellResult, 'bin', 'claude')
        if (existsSync(nvmPath)) return nvmPath
      }
    }
  } catch { /* nvm not installed */ }
  // Fallback — let the OS try
  return 'claude'
}

const SPAWN_TIMEOUT_MS = 15000
const INACTIVITY_TIMEOUT_MS = 120000
const INACTIVITY_CHECK_MS = 10000

export class CCProcess extends EventEmitter {
  private proc: ChildProcess | null = null
  private _sessionId: string | null = null
  private _state: ProcessState = 'idle'
  private spawnTimer: ReturnType<typeof setTimeout> | null = null
  private activityTimer: ReturnType<typeof setInterval> | null = null
  private lastActivity: number = 0
  private _pendingError: string | null = null

  get sessionId(): string | null {
    return this._sessionId
  }
  set sessionId(id: string | null) {
    this._sessionId = id
  }

  get state(): ProcessState {
    return this._state
  }

  /**
   * Spawn CC with --permission-mode default.
   * The PreToolUse hook in ~/.claude/settings.json handles all permission
   * decisions — no tool allow/deny lists needed.
   */
  sendPrompt(prompt: string, resumeSessionId?: string | null, cwd?: string): void {
    if (this._state === 'streaming' || this._state === 'spawning') return

    this.setState('spawning')
    this.clearTimers()

    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--add-dir', join(tmpdir(), 'c4-attachments'),
      '--permission-mode', 'default',
    ]

    const sid = resumeSessionId !== undefined ? resumeSessionId : this._sessionId
    if (sid) {
      args.push('--resume', sid)
    }

    this.proc = spawn(resolveClaudePath(), args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: cwd || undefined,
      env: { ...process.env }
    })

    let gotResult = false
    let stderrBuffer = ''
    this.lastActivity = Date.now()

    // Spawn timeout: if no event arrives within 15s, CC is not responding
    this.spawnTimer = setTimeout(() => {
      if (this._state === 'spawning') {
        this._pendingError = 'Claude Code is not responding. Check that the "claude" CLI is installed and on your PATH.'
        this.kill()
      }
    }, SPAWN_TIMEOUT_MS)

    // Inactivity timeout: generous because hook requests can block up to 120s
    this.activityTimer = setInterval(() => {
      if (this._state === 'streaming' && Date.now() - this.lastActivity > INACTIVITY_TIMEOUT_MS) {
        this._pendingError = 'Claude Code appears to be unresponsive. You can try sending your message again.'
        this.kill()
      }
    }, INACTIVITY_CHECK_MS)

    const parser = createStreamParser((event: unknown) => {
      this.lastActivity = Date.now()
      this.clearSpawnTimer()

      const ev = event as Record<string, unknown>
      if (ev.type === 'system' && typeof ev.session_id === 'string') {
        this._sessionId = ev.session_id
      }
      if (this._state === 'spawning') this.setState('streaming')
      if (ev.type === 'result') gotResult = true
      this.emit('cc-event', event)
      if (ev.type === 'result') {
        this.clearTimers()
        this.setState('idle')
      }
    })

    this.proc.stdout?.on('data', (data: Buffer) => {
      parser.feed(data.toString())
    })

    this.proc.stderr?.on('data', (data: Buffer) => {
      const text = data.toString()
      stderrBuffer += text
      console.error('[CC stderr]', text)
    })

    this.proc.on('error', (err) => {
      this.clearTimers()
      this.setState('error')

      let userMessage = err.message
      if (err.message.includes('ENOENT')) {
        userMessage = 'Claude Code CLI not found. Install it with: npm install -g @anthropic-ai/claude-code'
      }

      this.emit('cc-event', { type: 'error', error: userMessage })
    })

    this.proc.on('close', (code) => {
      this.clearTimers()

      if (!gotResult && (this._state === 'streaming' || this._state === 'spawning')) {
        const error = this._pendingError
          || (code !== 0 ? stderrBuffer.trim() || `Process exited with code ${code}` : undefined)
        this.emit('cc-event', {
          type: 'result',
          session_id: this._sessionId,
          total_cost_usd: 0,
          is_error: code !== 0 || !!this._pendingError,
          error,
        })
      }
      this._pendingError = null
      if (this._state === 'streaming' || this._state === 'spawning') {
        this.setState(code === 0 ? 'idle' : 'error')
      }
      this.proc = null
    })

    this.proc.stdin?.write(prompt)
    this.proc.stdin?.end()
  }

  kill(): void {
    this.clearTimers()
    if (this.proc) {
      this.proc.kill('SIGTERM')
      this.proc = null
    }
  }

  private clearSpawnTimer(): void {
    if (this.spawnTimer) {
      clearTimeout(this.spawnTimer)
      this.spawnTimer = null
    }
  }

  private clearTimers(): void {
    this.clearSpawnTimer()
    if (this.activityTimer) {
      clearInterval(this.activityTimer)
      this.activityTimer = null
    }
  }

  private setState(s: ProcessState): void {
    this._state = s
    this.emit('state-change', s)
  }
}
