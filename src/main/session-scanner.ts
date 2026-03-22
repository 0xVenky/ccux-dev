import { readdirSync, readFileSync, statSync, openSync, readSync, closeSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'
import type { SessionDB } from './session-db'

interface SessionMeta {
  title: string
  model: string | null
  projectPath: string | null
  createdAt: string
  updatedAt: string
}

function readHead(filePath: string, bytes = 65536): string {
  let fd: number
  try {
    fd = openSync(filePath, 'r')
  } catch {
    return ''
  }
  const buf = Buffer.alloc(bytes)
  const n = readSync(fd, buf, 0, bytes, 0)
  closeSync(fd)
  return buf.toString('utf-8', 0, n)
}

function parseSessionMeta(filePath: string): SessionMeta | null {
  const head = readHead(filePath)
  if (!head) return null

  const lines = head.split('\n').filter(l => l.trim())
  let title: string | null = null
  let model: string | null = null
  let projectPath: string | null = null
  let createdAt: string | null = null

  for (const line of lines) {
    try {
      const entry = JSON.parse(line)
      if (!createdAt && entry.timestamp) createdAt = entry.timestamp
      if (!projectPath && entry.cwd) projectPath = entry.cwd
      if (!title && entry.type === 'user' && entry.message?.content) {
        const c = entry.message.content
        if (typeof c === 'string') title = c.slice(0, 60)
      }
      if (!model && entry.type === 'assistant' && entry.message?.model) {
        model = entry.message.model
      }
      if (title && model && projectPath) break
    } catch {
      continue
    }
  }

  if (!title && !createdAt) return null

  // Use file mtime for updatedAt
  let updatedAt: string
  try {
    updatedAt = statSync(filePath).mtime.toISOString()
  } catch {
    updatedAt = createdAt || new Date().toISOString()
  }

  return {
    title: title || 'Untitled session',
    model,
    projectPath,
    createdAt: createdAt || new Date().toISOString(),
    updatedAt,
  }
}

export function scanSessions(db: SessionDB): number {
  const projectsDir = join(homedir(), '.claude', 'projects')
  let added = 0

  let projectDirs: string[]
  try {
    projectDirs = readdirSync(projectsDir)
  } catch {
    return 0
  }

  for (const dir of projectDirs) {
    const fullDir = join(projectsDir, dir)
    let stat
    try {
      stat = statSync(fullDir)
    } catch {
      continue
    }
    if (!stat.isDirectory()) continue

    let files: string[]
    try {
      files = readdirSync(fullDir).filter(f => f.endsWith('.jsonl'))
    } catch {
      continue
    }

    for (const file of files) {
      const sessionId = file.replace('.jsonl', '')
      if (db.getSession(sessionId)) continue

      const meta = parseSessionMeta(join(fullDir, file))
      if (!meta) continue

      db.upsertSession({
        id: sessionId,
        title: meta.title,
        project_path: meta.projectPath || '',
        project_path_encoded: dir,
        model: meta.model,
        created_at: meta.createdAt,
        updated_at: meta.updatedAt,
      })
      added++
    }
  }

  return added
}

export function encodeProjectPath(path: string): string {
  return path.replace(/\//g, '-')
}

// ── Token extraction from JSONL files ──

interface SessionUsage {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheCreateTokens: number
}

function extractUsageFromJSONL(filePath: string): SessionUsage {
  let content: string
  try {
    content = readFileSync(filePath, 'utf-8')
  } catch {
    return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreateTokens: 0 }
  }

  let inputTokens = 0
  let outputTokens = 0
  let cacheReadTokens = 0
  let cacheCreateTokens = 0

  const lines = content.split('\n')
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const entry = JSON.parse(line)
      if (entry.type !== 'assistant') continue
      const msg = entry.message
      if (!msg || !msg.stop_reason) continue // Only count final message per turn
      const usage = msg.usage
      if (!usage || !usage.output_tokens) continue

      inputTokens += usage.input_tokens || 0
      outputTokens += usage.output_tokens || 0
      cacheReadTokens += usage.cache_read_input_tokens || 0
      cacheCreateTokens += usage.cache_creation_input_tokens || 0
    } catch {
      continue
    }
  }

  return { inputTokens, outputTokens, cacheReadTokens, cacheCreateTokens }
}

// Approximate cost based on model pricing (per million tokens)
const MODEL_PRICING: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  'claude-opus-4-6':   { input: 15, output: 75, cacheRead: 1.5, cacheWrite: 18.75 },
  'claude-sonnet-4-6': { input: 3,  output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
  'claude-haiku-4-5':  { input: 0.8, output: 4, cacheRead: 0.08, cacheWrite: 1 },
  // Fallback for older/unknown models
  'default':           { input: 3,  output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
}

function estimateCost(usage: SessionUsage, model: string | null): number {
  // Find matching pricing
  let pricing = MODEL_PRICING['default']
  if (model) {
    for (const [key, p] of Object.entries(MODEL_PRICING)) {
      if (key !== 'default' && model.includes(key)) {
        pricing = p
        break
      }
    }
  }

  const cost =
    (usage.inputTokens / 1_000_000) * pricing.input +
    (usage.outputTokens / 1_000_000) * pricing.output +
    (usage.cacheReadTokens / 1_000_000) * pricing.cacheRead +
    (usage.cacheCreateTokens / 1_000_000) * pricing.cacheWrite

  return Math.round(cost * 10000) / 10000 // Round to 4 decimal places
}

/**
 * Backfill token counts and titles for sessions that have 0 tokens in the database.
 * Reads the full JSONL file for each session and sums up usage data.
 * Does NOT modify updated_at timestamps.
 * Returns number of sessions updated.
 */
export function backfillTokens(db: SessionDB): number {
  const projectsDir = join(homedir(), '.claude', 'projects')
  const sessions = db.listSessions()
  let updated = 0

  for (const session of sessions) {
    const jsonlPath = join(projectsDir, session.project_path_encoded, `${session.id}.jsonl`)
    const needsTokens = (session.total_input_tokens || 0) + (session.total_output_tokens || 0) === 0
    const needsTitle = !session.title || session.title === 'Untitled session'

    if (!needsTokens && !needsTitle) continue

    // For tokens, read the full file
    if (needsTokens) {
      const usage = extractUsageFromJSONL(jsonlPath)
      const totalIn = usage.inputTokens + usage.cacheReadTokens + usage.cacheCreateTokens
      const totalOut = usage.outputTokens

      if (totalIn > 0 || totalOut > 0) {
        db.backfillTokens(session.id, totalIn, totalOut, usage.cacheReadTokens)

        // Also estimate cost if it's 0
        if ((session.total_cost_usd || 0) === 0) {
          const cost = estimateCost(usage, session.model)
          if (cost > 0) db.backfillCost(session.id, cost)
        }
        updated++
      }
    }

    // For title, re-read head of file (now with 64KB instead of 8KB)
    if (needsTitle) {
      const meta = parseSessionMeta(jsonlPath)
      if (meta && meta.title && meta.title !== 'Untitled session') {
        db.upsertSession({ id: session.id, title: meta.title })
      }
    }
  }

  return updated
}

/**
 * Repair updated_at timestamps from JSONL file mtimes.
 * Use when timestamps were accidentally overwritten.
 */
export function repairTimestamps(db: SessionDB): number {
  const projectsDir = join(homedir(), '.claude', 'projects')
  const sessions = db.listSessions()
  let repaired = 0

  // If many sessions have the same updated_at (within 30s), they were likely corrupted
  const times = sessions.map(s => new Date(s.updated_at).getTime())
  const recent = times.filter(t => Math.abs(t - Date.now()) < 300_000) // within 5 min
  if (recent.length < 10) return 0 // Not enough to indicate corruption

  for (const session of sessions) {
    const jsonlPath = join(projectsDir, session.project_path_encoded, `${session.id}.jsonl`)
    try {
      const mtime = statSync(jsonlPath).mtime.toISOString()
      // Only repair if the current updated_at is suspiciously recent (within 5 min)
      const sessionTime = new Date(session.updated_at).getTime()
      if (Math.abs(sessionTime - Date.now()) < 300_000) {
        db.upsertSession({ id: session.id, updated_at: mtime })
        repaired++
      }
    } catch {
      continue
    }
  }

  return repaired
}
