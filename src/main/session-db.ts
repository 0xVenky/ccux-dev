import Database from 'better-sqlite3'
import { join } from 'path'
import { mkdirSync } from 'fs'
import { homedir } from 'os'

export interface SessionRow {
  id: string
  title: string
  project_path: string
  project_path_encoded: string
  model: string | null
  status: string
  total_cost_usd: number
  pinned: number
  pin_color: string | null
  pin_order: number
  total_input_tokens: number
  total_output_tokens: number
  total_cache_read: number
  created_at: string
  updated_at: string
}

export interface AutomationRow {
  id: string
  name: string
  description: string
  icon: string
  prompt_template: string
  variables: string // JSON array
  project_scope: string
  usage_count: number
  created_at: string
  updated_at: string
}

export class SessionDB {
  private db: Database.Database

  constructor() {
    const dir = join(homedir(), '.config', 'ccux')
    mkdirSync(dir, { recursive: true })
    this.db = new Database(join(dir, 'sessions.db'))
    this.db.pragma('journal_mode = WAL')
    this.init()
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT,
        project_path TEXT,
        project_path_encoded TEXT,
        model TEXT,
        status TEXT DEFAULT 'active',
        total_cost_usd REAL DEFAULT 0,
        pinned INTEGER DEFAULT 0,
        pin_color TEXT,
        pin_order INTEGER DEFAULT 0,
        created_at TEXT,
        updated_at TEXT
      )
    `)

    // Migration: add pin columns if they don't exist
    try {
      this.db.exec('ALTER TABLE sessions ADD COLUMN pinned INTEGER DEFAULT 0')
      this.db.exec('ALTER TABLE sessions ADD COLUMN pin_color TEXT')
      this.db.exec('ALTER TABLE sessions ADD COLUMN pin_order INTEGER DEFAULT 0')
    } catch {
      // columns already exist
    }

    // Migration: add token columns if they don't exist
    try {
      this.db.exec('ALTER TABLE sessions ADD COLUMN total_input_tokens INTEGER DEFAULT 0')
      this.db.exec('ALTER TABLE sessions ADD COLUMN total_output_tokens INTEGER DEFAULT 0')
      this.db.exec('ALTER TABLE sessions ADD COLUMN total_cache_read INTEGER DEFAULT 0')
    } catch { }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pinned_references (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_path TEXT,
        file_path TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `)

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS claudemd_checkpoints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_path TEXT,
        content_hash TEXT,
        content_length INTEGER,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `)

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS automations (
        id TEXT PRIMARY KEY,
        name TEXT,
        description TEXT,
        icon TEXT DEFAULT '⚡',
        prompt_template TEXT,
        variables TEXT DEFAULT '[]',
        project_scope TEXT DEFAULT 'global',
        usage_count INTEGER DEFAULT 0,
        created_at TEXT,
        updated_at TEXT
      )
    `)

    // FTS5 virtual table for full-text session search
    this.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS session_transcripts USING fts5(
        session_id,
        content,
        tokenize='porter unicode61'
      )
    `)

    // Track which sessions have been indexed
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS search_index_status (
        session_id TEXT PRIMARY KEY,
        indexed_at TEXT
      )
    `)

    // Always-allow rules for permission system (persisted across sessions)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS always_allow_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule TEXT UNIQUE NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `)

    this.seedBuiltinAutomations()
  }

  private seedBuiltinAutomations(): void {
    const count = this.db.prepare('SELECT COUNT(*) as c FROM automations WHERE id LIKE ?').get('builtin-%') as { c: number }
    if (count.c > 0) return

    const now = new Date().toISOString()
    const builtins: Array<Omit<AutomationRow, 'usage_count' | 'created_at' | 'updated_at'>> = [
      {
        id: 'builtin-code-review',
        name: 'Code Review',
        description: 'Review staged changes for bugs, style issues, and security vulnerabilities',
        icon: '🔍',
        prompt_template: 'Review the following git diff for bugs, style issues, security vulnerabilities, and suggest improvements:\n\n```diff\n{{git_diff}}\n```',
        variables: JSON.stringify([{ name: 'git_diff', label: 'Git Diff', type: 'auto_git_diff' }]),
        project_scope: 'global',
      },
      {
        id: 'builtin-write-tests',
        name: 'Write Tests',
        description: 'Write comprehensive tests for a file',
        icon: '🧪',
        prompt_template: 'Write comprehensive tests for {{file_path}}. Include edge cases and error handling. Use the project\'s existing test framework.',
        variables: JSON.stringify([{ name: 'file_path', label: 'File Path', type: 'file_picker' }]),
        project_scope: 'global',
      },
      {
        id: 'builtin-explore',
        name: 'Explore Codebase',
        description: 'Get a high-level overview of the project architecture',
        icon: '🗺️',
        prompt_template: 'Give me a high-level overview of this project\'s architecture. Read the key files and explain what it does, the tech stack, code organization, and how modules interact.',
        variables: '[]',
        project_scope: 'global',
      },
      {
        id: 'builtin-fix-build',
        name: 'Fix Build',
        description: 'Diagnose and fix build errors',
        icon: '🔧',
        prompt_template: 'The build is failing with this error:\n\n```\n{{error}}\n```\n\nDiagnose and fix it.',
        variables: JSON.stringify([{ name: 'error', label: 'Error Output', type: 'text' }]),
        project_scope: 'global',
      },
      {
        id: 'builtin-commit-message',
        name: 'Commit Message',
        description: 'Generate a conventional commit message for staged changes',
        icon: '📝',
        prompt_template: 'Generate a conventional commit message for these changes. Return ONLY the message.\n\n```diff\n{{git_diff}}\n```',
        variables: JSON.stringify([{ name: 'git_diff', label: 'Git Diff', type: 'auto_git_diff' }]),
        project_scope: 'global',
      },
      {
        id: 'builtin-refactor',
        name: 'Refactor',
        description: 'Refactor a file to improve readability and reduce duplication',
        icon: '✨',
        prompt_template: 'Refactor {{file_path}} to improve readability, reduce duplication, and follow best practices. Explain each change.',
        variables: JSON.stringify([{ name: 'file_path', label: 'File Path', type: 'file_picker' }]),
        project_scope: 'global',
      },
      {
        id: 'builtin-security-audit',
        name: 'Security Audit',
        description: 'Audit a file for security vulnerabilities',
        icon: '🛡️',
        prompt_template: 'Audit {{file_path}} for security vulnerabilities including injection, auth issues, and data exposure. For each issue, explain the risk and provide a fix.',
        variables: JSON.stringify([{ name: 'file_path', label: 'File Path', type: 'file_picker' }]),
        project_scope: 'global',
      },
    ]

    const stmt = this.db.prepare(
      'INSERT INTO automations (id, name, description, icon, prompt_template, variables, project_scope, usage_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
    )
    for (const a of builtins) {
      stmt.run(a.id, a.name, a.description, a.icon, a.prompt_template, a.variables, a.project_scope, now, now)
    }
  }

  listSessions(): SessionRow[] {
    return this.db.prepare(
      'SELECT * FROM sessions ORDER BY updated_at DESC'
    ).all() as SessionRow[]
  }

  getSession(id: string): SessionRow | undefined {
    return this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | undefined
  }

  upsertSession(session: Partial<SessionRow> & { id: string }): void {
    const existing = this.getSession(session.id)
    if (existing) {
      const sets: string[] = []
      const vals: unknown[] = []
      for (const [k, v] of Object.entries(session)) {
        if (k !== 'id' && v !== undefined) {
          sets.push(`${k} = ?`)
          vals.push(v)
        }
      }
      if (sets.length > 0) {
        vals.push(session.id)
        this.db.prepare(`UPDATE sessions SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
      }
    } else {
      const keys = Object.keys(session)
      const ph = keys.map(() => '?').join(', ')
      this.db.prepare(`INSERT INTO sessions (${keys.join(', ')}) VALUES (${ph})`).run(
        ...Object.values(session)
      )
    }
  }

  updateCost(id: string, cost: number): void {
    this.db.prepare(
      'UPDATE sessions SET total_cost_usd = ?, updated_at = ? WHERE id = ?'
    ).run(cost, new Date().toISOString(), id)
  }

  updateTokens(id: string, input: number, output: number, cacheRead: number): void {
    this.db.prepare(
      'UPDATE sessions SET total_input_tokens = ?, total_output_tokens = ?, total_cache_read = ?, updated_at = ? WHERE id = ?'
    ).run(input, output, cacheRead, new Date().toISOString(), id)
  }

  /** Update tokens without changing updated_at — used for historical backfill */
  backfillTokens(id: string, input: number, output: number, cacheRead: number): void {
    this.db.prepare(
      'UPDATE sessions SET total_input_tokens = ?, total_output_tokens = ?, total_cache_read = ? WHERE id = ?'
    ).run(input, output, cacheRead, id)
  }

  /** Update cost without changing updated_at — used for historical backfill */
  backfillCost(id: string, cost: number): void {
    this.db.prepare(
      'UPDATE sessions SET total_cost_usd = ? WHERE id = ?'
    ).run(cost, id)
  }

  // ── References ──

  listReferences(projectPath: string): Array<{id: number; file_path: string; created_at: string}> {
    return this.db.prepare('SELECT id, file_path, created_at FROM pinned_references WHERE project_path = ? ORDER BY created_at DESC').all(projectPath) as any[]
  }

  pinReference(projectPath: string, filePath: string): void {
    this.db.prepare('INSERT INTO pinned_references (project_path, file_path) VALUES (?, ?)').run(projectPath, filePath)
  }

  unpinReference(id: number): void {
    this.db.prepare('DELETE FROM pinned_references WHERE id = ?').run(id)
  }

  // ── CLAUDE.md Checkpoints ──

  addCheckpoint(projectPath: string, contentHash: string, contentLength: number): void {
    this.db.prepare('INSERT INTO claudemd_checkpoints (project_path, content_hash, content_length) VALUES (?, ?, ?)').run(projectPath, contentHash, contentLength)
  }

  getCheckpoints(projectPath: string): Array<{id: number; content_hash: string; content_length: number; timestamp: string}> {
    return this.db.prepare('SELECT * FROM claudemd_checkpoints WHERE project_path = ? ORDER BY timestamp DESC').all(projectPath) as any[]
  }

  // ── Dashboard ──

  dashboardCostByProject(days: number): Array<{project_path: string; cost: number; sessions: number}> {
    const where = days > 0 ? `WHERE updated_at > datetime('now', '-${days} days')` : ''
    return this.db.prepare(`SELECT project_path, SUM(total_cost_usd) as cost, COUNT(*) as sessions FROM sessions ${where} GROUP BY project_path ORDER BY cost DESC`).all() as any[]
  }

  dashboardTokensByProject(days: number): Array<{project_path: string; tokens: number; cost: number; sessions: number}> {
    const where = days > 0 ? `WHERE updated_at > datetime('now', '-${days} days')` : ''
    return this.db.prepare(`SELECT project_path, SUM(total_input_tokens + total_output_tokens) as tokens, SUM(total_cost_usd) as cost, COUNT(*) as sessions FROM sessions ${where} GROUP BY project_path ORDER BY tokens DESC`).all() as any[]
  }

  dashboardTotalTokens(days: number): {tokens: number; cost: number; count: number} {
    const where = days > 0 ? `WHERE updated_at > datetime('now', '-${days} days')` : ''
    const row = this.db.prepare(`SELECT SUM(total_input_tokens + total_output_tokens) as tokens, SUM(total_cost_usd) as cost, COUNT(*) as count FROM sessions ${where}`).get() as any
    return { tokens: row?.tokens || 0, cost: row?.cost || 0, count: row?.count || 0 }
  }

  dashboardTopByTokens(limit: number): SessionRow[] {
    return this.db.prepare('SELECT * FROM sessions ORDER BY (total_input_tokens + total_output_tokens) DESC LIMIT ?').all(limit) as SessionRow[]
  }

  dashboardCostByModel(days: number): Array<{model: string; cost: number; sessions: number}> {
    const where = days > 0 ? `WHERE updated_at > datetime('now', '-${days} days')` : ''
    return this.db.prepare(`SELECT model, SUM(total_cost_usd) as cost, COUNT(*) as sessions FROM sessions ${where} GROUP BY model ORDER BY cost DESC`).all() as any[]
  }

  dashboardActivity(): Array<{day: string; sessions: number; cost: number}> {
    return this.db.prepare(`SELECT date(updated_at) as day, COUNT(*) as sessions, SUM(total_cost_usd) as cost FROM sessions WHERE updated_at > datetime('now', '-90 days') GROUP BY day ORDER BY day`).all() as any[]
  }

  dashboardEfficiency(days: number): {avg_tokens: number; cache_rate: number; avg_cost: number} {
    const where = days > 0 ? `WHERE updated_at > datetime('now', '-${days} days')` : ''
    const row = this.db.prepare(`SELECT AVG(total_input_tokens + total_output_tokens) as avg_tokens, SUM(total_cache_read) * 100.0 / NULLIF(SUM(total_input_tokens + total_cache_read), 0) as cache_rate, AVG(total_cost_usd) as avg_cost FROM sessions ${where}`).get() as any
    return { avg_tokens: row?.avg_tokens || 0, cache_rate: row?.cache_rate || 0, avg_cost: row?.avg_cost || 0 }
  }

  dashboardTopExpensive(limit: number): SessionRow[] {
    return this.db.prepare('SELECT * FROM sessions ORDER BY total_cost_usd DESC LIMIT ?').all(limit) as SessionRow[]
  }

  dashboardTotalCost(days: number): {total: number; count: number} {
    const where = days > 0 ? `WHERE updated_at > datetime('now', '-${days} days')` : ''
    const row = this.db.prepare(`SELECT SUM(total_cost_usd) as total, COUNT(*) as count FROM sessions ${where}`).get() as any
    return { total: row?.total || 0, count: row?.count || 0 }
  }

  // ── Projects ──

  listProjects(): Array<{ project_path: string; session_count: number; latest: string }> {
    return this.db.prepare(
      `SELECT project_path, COUNT(*) as session_count, MAX(updated_at) as latest
       FROM sessions WHERE project_path != ''
       GROUP BY project_path ORDER BY latest DESC`
    ).all() as Array<{ project_path: string; session_count: number; latest: string }>
  }

  listSessionsByProject(projectPath: string): SessionRow[] {
    return this.db.prepare(
      'SELECT * FROM sessions WHERE project_path = ? ORDER BY updated_at DESC'
    ).all(projectPath) as SessionRow[]
  }

  // ── Pins ──

  pinSession(id: string, color: string): boolean {
    const pinCount = (this.db.prepare('SELECT COUNT(*) as c FROM sessions WHERE pinned = 1').get() as { c: number }).c
    if (pinCount >= 5) return false
    const order = pinCount + 1
    this.db.prepare('UPDATE sessions SET pinned = 1, pin_color = ?, pin_order = ? WHERE id = ?').run(color, order, id)
    return true
  }

  unpinSession(id: string): void {
    const session = this.getSession(id)
    if (!session) return
    this.db.prepare('UPDATE sessions SET pinned = 0, pin_color = NULL, pin_order = 0 WHERE id = ?').run(id)
    // Reorder remaining pins
    const pinned = this.db.prepare('SELECT id FROM sessions WHERE pinned = 1 ORDER BY pin_order ASC').all() as Array<{ id: string }>
    pinned.forEach((p, i) => {
      this.db.prepare('UPDATE sessions SET pin_order = ? WHERE id = ?').run(i + 1, p.id)
    })
  }

  getPinnedSessions(): SessionRow[] {
    return this.db.prepare(
      'SELECT * FROM sessions WHERE pinned = 1 ORDER BY pin_order ASC'
    ).all() as SessionRow[]
  }

  getPinCount(): number {
    return (this.db.prepare('SELECT COUNT(*) as c FROM sessions WHERE pinned = 1').get() as { c: number }).c
  }

  // ── Automations ──

  listAutomations(): AutomationRow[] {
    return this.db.prepare(
      'SELECT * FROM automations ORDER BY usage_count DESC, name ASC'
    ).all() as AutomationRow[]
  }

  getAutomation(id: string): AutomationRow | undefined {
    return this.db.prepare('SELECT * FROM automations WHERE id = ?').get(id) as AutomationRow | undefined
  }

  createAutomation(a: Omit<AutomationRow, 'usage_count' | 'created_at' | 'updated_at'>): void {
    const now = new Date().toISOString()
    this.db.prepare(
      'INSERT INTO automations (id, name, description, icon, prompt_template, variables, project_scope, usage_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
    ).run(a.id, a.name, a.description, a.icon, a.prompt_template, a.variables, a.project_scope, now, now)
  }

  updateAutomation(id: string, updates: Partial<AutomationRow>): void {
    const sets: string[] = []
    const vals: unknown[] = []
    for (const [k, v] of Object.entries(updates)) {
      if (k !== 'id' && v !== undefined) {
        sets.push(`${k} = ?`)
        vals.push(v)
      }
    }
    sets.push('updated_at = ?')
    vals.push(new Date().toISOString())
    vals.push(id)
    if (sets.length > 0) {
      this.db.prepare(`UPDATE automations SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
    }
  }

  deleteAutomation(id: string): void {
    this.db.prepare('DELETE FROM automations WHERE id = ?').run(id)
  }

  incrementAutomationUsage(id: string): void {
    this.db.prepare(
      'UPDATE automations SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), id)
  }

  // ── Always-Allow Rules ──

  listAlwaysAllowRules(): string[] {
    const rows = this.db.prepare('SELECT rule FROM always_allow_rules ORDER BY created_at ASC').all() as Array<{ rule: string }>
    return rows.map(r => r.rule)
  }

  addAlwaysAllowRule(rule: string): void {
    this.db.prepare('INSERT OR IGNORE INTO always_allow_rules (rule) VALUES (?)').run(rule)
  }

  removeAlwaysAllowRule(rule: string): void {
    this.db.prepare('DELETE FROM always_allow_rules WHERE rule = ?').run(rule)
  }

  clearAlwaysAllowRules(): void {
    this.db.prepare('DELETE FROM always_allow_rules').run()
  }

  // ── Search ──

  isSessionIndexed(sessionId: string): boolean {
    const row = this.db.prepare('SELECT 1 FROM search_index_status WHERE session_id = ?').get(sessionId)
    return !!row
  }

  indexSession(sessionId: string, content: string): void {
    // Remove old entries first
    this.db.prepare('DELETE FROM session_transcripts WHERE session_id = ?').run(sessionId)
    this.db.prepare('INSERT INTO session_transcripts (session_id, content) VALUES (?, ?)').run(sessionId, content)
    this.db.prepare('INSERT OR REPLACE INTO search_index_status (session_id, indexed_at) VALUES (?, ?)').run(sessionId, new Date().toISOString())
  }

  getUnindexedSessionIds(): string[] {
    const rows = this.db.prepare(
      'SELECT s.id FROM sessions s LEFT JOIN search_index_status si ON s.id = si.session_id WHERE si.session_id IS NULL'
    ).all() as Array<{ id: string }>
    return rows.map(r => r.id)
  }

  searchSessions(query: string, limit = 20): Array<{ session_id: string; snippet: string }> {
    // Search FTS table
    const ftsResults = this.db.prepare(
      `SELECT session_id, snippet(session_transcripts, 1, '<mark>', '</mark>', '...', 40) as snippet
       FROM session_transcripts
       WHERE content MATCH ?
       LIMIT ?`
    ).all(query, limit) as Array<{ session_id: string; snippet: string }>

    // Also search session titles (prefix match)
    const titleResults = this.db.prepare(
      `SELECT id as session_id, title as snippet FROM sessions
       WHERE title LIKE ? COLLATE NOCASE
       LIMIT ?`
    ).all(`%${query}%`, limit) as Array<{ session_id: string; snippet: string }>

    // Merge, dedup by session_id (FTS results first)
    const seen = new Set<string>()
    const merged: Array<{ session_id: string; snippet: string }> = []
    for (const r of [...ftsResults, ...titleResults]) {
      if (seen.has(r.session_id)) continue
      seen.add(r.session_id)
      merged.push(r)
    }
    return merged.slice(0, limit)
  }

  close(): void {
    this.db.close()
  }
}
