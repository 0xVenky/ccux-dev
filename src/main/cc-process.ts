import { ChildProcess, spawn } from 'child_process'
import { EventEmitter } from 'events'
import { createStreamParser } from './stream-parser'

export type ProcessState = 'idle' | 'spawning' | 'streaming' | 'error'

export class CCProcess extends EventEmitter {
  private proc: ChildProcess | null = null
  private _sessionId: string | null = null
  private _state: ProcessState = 'idle'

  get sessionId(): string | null {
    return this._sessionId
  }
  set sessionId(id: string | null) {
    this._sessionId = id
  }

  get state(): ProcessState {
    return this._state
  }

  sendPrompt(prompt: string, resumeSessionId?: string | null, cwd?: string): void {
    if (this._state === 'streaming' || this._state === 'spawning') return

    this.setState('spawning')

    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages'
    ]

    const sid = resumeSessionId !== undefined ? resumeSessionId : this._sessionId
    if (sid) {
      args.push('--resume', sid)
      args.push('--dangerously-skip-permissions')
    }

    this.proc = spawn('claude', args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: cwd || undefined,
      env: { ...process.env }
    })

    const parser = createStreamParser((event: unknown) => {
      const ev = event as Record<string, unknown>
      if (ev.type === 'system' && typeof ev.session_id === 'string') {
        this._sessionId = ev.session_id
      }
      if (this._state === 'spawning') this.setState('streaming')
      this.emit('cc-event', event)
      if (ev.type === 'result') {
        this.setState('idle')
      }
    })

    this.proc.stdout?.on('data', (data: Buffer) => {
      parser.feed(data.toString())
    })

    this.proc.stderr?.on('data', (data: Buffer) => {
      console.error('[CC stderr]', data.toString())
    })

    this.proc.on('error', (err) => {
      this.setState('error')
      this.emit('cc-event', { type: 'error', error: err.message })
    })

    this.proc.on('close', (code) => {
      if (this._state === 'streaming' || this._state === 'spawning') {
        this.setState(code === 0 ? 'idle' : 'error')
      }
      this.proc = null
    })

    this.proc.stdin?.write(prompt)
    this.proc.stdin?.end()
  }

  kill(): void {
    if (this.proc) {
      this.proc.kill('SIGTERM')
      this.proc = null
    }
  }

  private setState(s: ProcessState): void {
    this._state = s
    this.emit('state-change', s)
  }
}
