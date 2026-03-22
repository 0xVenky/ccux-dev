/**
 * PreToolUse Hook Server
 *
 * HTTP server on 127.0.0.1 (random port) that receives PreToolUse hook
 * requests from CC, evaluates permissions via evaluatePermission(), and
 * either responds immediately (allow/deny) or holds the response while
 * waiting for user input via the PermissionCard UI.
 *
 * Also manages hook config injection/removal in ~/.claude/settings.json.
 */

import { createServer, IncomingMessage, ServerResponse } from 'http'
import type { Server } from 'http'
import { readFile, writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { homedir } from 'os'
import { existsSync } from 'fs'
import { evaluatePermission, buildAlwaysAllowRule, type C4PermissionMode } from './permissions'

const SETTINGS_PATH = join(homedir(), '.claude', 'settings.json')
const AUTO_DENY_TIMEOUT_MS = 60_000

export interface PendingPermission {
  requestId: string
  toolName: string
  toolInput: Record<string, unknown>
  toolUseId: string
}

interface HeldRequest {
  res: ServerResponse
  timer: ReturnType<typeof setTimeout>
  toolName: string
  toolInput: Record<string, unknown>
}

interface HookServerOpts {
  getMode: () => C4PermissionMode
  getRules: () => string[]
  onAskUser: (req: PendingPermission) => void
}

export class HookServer {
  private server: Server | null = null
  private port = 0
  private pending = new Map<string, HeldRequest>()
  private opts: HookServerOpts
  private reqSeq = 0

  constructor(opts: HookServerOpts) {
    this.opts = opts
  }

  /** Start the HTTP server on a random port. Returns the port number. */
  async start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server = createServer((req, res) => {
        if (req.method === 'POST' && req.url === '/hook') {
          this.handleHook(req, res)
        } else if (req.method === 'GET' && req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end('{"status":"ok"}')
        } else {
          res.writeHead(404)
          res.end()
        }
      })

      this.server.on('error', reject)

      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address() as { port: number }
        this.port = addr.port
        console.log(`[HookServer] Listening on 127.0.0.1:${this.port}`)
        resolve(this.port)
      })
    })
  }

  /** Stop the server and deny all pending requests. */
  stop(): void {
    // Deny all pending requests
    for (const [id, held] of this.pending) {
      clearTimeout(held.timer)
      this.respond(held.res, 'deny', 'CCUX shutting down')
      this.pending.delete(id)
    }
    if (this.server) {
      this.server.close()
      this.server = null
    }
  }

  getPort(): number {
    return this.port
  }

  /** Resolve a pending permission request (called when user clicks Allow/Deny). */
  resolvePermission(requestId: string, decision: 'allow' | 'deny'): void {
    const held = this.pending.get(requestId)
    if (!held) return
    clearTimeout(held.timer)
    this.pending.delete(requestId)
    this.respond(held.res, decision, decision === 'deny' ? 'Denied by user' : 'Approved by user')
  }

  // ── Hook Config Management ──

  /** Inject our hook entry into ~/.claude/settings.json */
  static async injectHookConfig(port: number): Promise<void> {
    const dir = join(homedir(), '.claude')
    if (!existsSync(dir)) await mkdir(dir, { recursive: true })

    let settings: Record<string, unknown> = {}
    try {
      const raw = await readFile(SETTINGS_PATH, 'utf-8')
      settings = JSON.parse(raw)
    } catch { /* file doesn't exist or invalid JSON, start fresh */ }

    // Ensure hooks.PreToolUse exists as an array
    if (!settings.hooks || typeof settings.hooks !== 'object') settings.hooks = {}
    const hooks = settings.hooks as Record<string, unknown>
    if (!Array.isArray(hooks.PreToolUse)) hooks.PreToolUse = []

    // Remove ALL stale CCUX hook entries (any localhost hook) before adding ours.
    // If a previous CCUX instance crashed without cleanup, its dead hook would
    // cause every tool use to hang for 120s waiting for a response.
    hooks.PreToolUse = (hooks.PreToolUse as Array<Record<string, unknown>>).filter(entry => {
      const entryHooks = entry.hooks as Array<Record<string, unknown>> | undefined
      return !entryHooks?.some(h => (h.url as string)?.includes('127.0.0.1'))
    })

    // Add our fresh entry
    ;(hooks.PreToolUse as Array<Record<string, unknown>>).push({
      matcher: '*',
      hooks: [{
        type: 'http',
        url: `http://127.0.0.1:${port}/hook`,
        timeout: 120,
      }],
    })

    await writeFile(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf-8')
    console.log(`[HookServer] Injected hook config into ${SETTINGS_PATH}`)
  }

  /** Remove our hook entry from ~/.claude/settings.json */
  static async removeHookConfig(port: number): Promise<void> {
    try {
      const raw = await readFile(SETTINGS_PATH, 'utf-8')
      const settings = JSON.parse(raw)

      const hooks = settings.hooks as Record<string, unknown> | undefined
      if (!hooks) return

      const preToolUse = hooks.PreToolUse as Array<Record<string, unknown>> | undefined
      if (!Array.isArray(preToolUse)) return

      // Remove our entry (identified by port in URL)
      hooks.PreToolUse = preToolUse.filter(entry => {
        const entryHooks = entry.hooks as Array<Record<string, unknown>> | undefined
        return !entryHooks?.some(h => (h.url as string)?.includes(`127.0.0.1:${port}`))
      })

      // Clean up empty structures
      if ((hooks.PreToolUse as unknown[]).length === 0) delete hooks.PreToolUse
      if (Object.keys(hooks).length === 0) delete settings.hooks

      await writeFile(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf-8')
      console.log(`[HookServer] Removed hook config from ${SETTINGS_PATH}`)
    } catch (err) {
      console.error('[HookServer] Failed to clean up hook config:', err)
    }
  }

  // ── Private ──

  private async handleHook(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const body = await this.readBody(req)
      const payload = JSON.parse(body)

      const toolName = payload.tool_name as string || ''
      const toolInput = (payload.tool_input as Record<string, unknown>) || {}
      const toolUseId = payload.tool_use_id as string || ''

      const mode = this.opts.getMode()
      const rules = this.opts.getRules()
      const decision = evaluatePermission(toolName, toolInput, mode, rules)

      if (decision.action === 'allow') {
        this.respond(res, 'allow', decision.reason || 'Approved by CCUX')
        return
      }

      if (decision.action === 'deny') {
        this.respond(res, 'deny', decision.reason || 'Blocked by CCUX')
        return
      }

      // ASK: hold the response, notify the renderer
      const requestId = `perm-${++this.reqSeq}-${Date.now()}`

      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        this.respond(res, 'deny', 'Timed out waiting for user approval (60s)')
      }, AUTO_DENY_TIMEOUT_MS)

      // Clean up if client disconnects
      res.on('close', () => {
        const held = this.pending.get(requestId)
        if (held) {
          clearTimeout(held.timer)
          this.pending.delete(requestId)
        }
      })

      this.pending.set(requestId, { res, timer, toolName, toolInput })

      this.opts.onAskUser({
        requestId,
        toolName,
        toolInput,
        toolUseId,
      })

    } catch (err) {
      console.error('[HookServer] Error handling hook:', err)
      // On error, allow the tool (fail-open, CC's permission mode is the safety net)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end('{}')
    }
  }

  private respond(res: ServerResponse, decision: 'allow' | 'deny', reason: string): void {
    if (res.writableEnded) return
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: decision,
        permissionDecisionReason: reason,
      },
    }))
  }

  private readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      let data = ''
      req.on('data', (chunk: Buffer) => { data += chunk.toString() })
      req.on('end', () => resolve(data))
      req.on('error', reject)
    })
  }
}
