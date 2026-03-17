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

function readHead(filePath: string, bytes = 8192): string {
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
