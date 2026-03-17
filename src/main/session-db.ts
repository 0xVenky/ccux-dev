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
  created_at: string
  updated_at: string
}

export class SessionDB {
  private db: Database.Database

  constructor() {
    const dir = join(homedir(), '.config', 'c4code')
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
        created_at TEXT,
        updated_at TEXT
      )
    `)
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

  close(): void {
    this.db.close()
  }
}
