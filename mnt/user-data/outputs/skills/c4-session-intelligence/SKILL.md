---
name: c4-session-intelligence
description: "Session management, SQLite database, cost tracking, and intelligence dashboard for C4.code. Use when building session list, session switching, session metadata, SQLite schema, cost analytics, token tracking, session search, filters, CLAUDE.md effectiveness tracking, or the intelligence dashboard. Triggers on: session, SQLite, database, cost tracking, token usage, analytics, dashboard, session search, session filters, weekly digest, session sync."
---

# C4.code Session Intelligence Skill

## CC Session Storage (from spike)

CC stores sessions at:
```
~/.claude/projects/{encoded-path}/{session-id}.jsonl
```

Path encoding: `/` → `-`. Example: `/Users/venky/metrom` → `-Users-venky-metrom`

Each `.jsonl` is an append-only linked list:
- Messages link via `parentUuid` → `uuid`
- Types: `user`, `assistant`, `queue-operation`, `file-history-snapshot`, `last-prompt`
- `isSidechain: true` marks branched/alternative responses

Other CC files:
- `~/.claude/sessions/{pid}.json` — maps PID to sessionId + cwd + startedAt
- `~/.claude/history.jsonl` — global prompt history with timestamps and project paths
- `~/.claude/readout-cost-cache.json` — per-day token usage aggregates
- `~/.claude/readout-pricing.json` — model pricing table

## SQLite Database

Location: `~/.config/c4code/sessions.db`
Library: `better-sqlite3` (synchronous, fast, works in Electron main process)

### Schema

```sql
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,              -- CC session UUID
  title TEXT,                        -- User-editable, auto-generated from first prompt
  project_path TEXT,                 -- Absolute path (not encoded)
  project_path_encoded TEXT,         -- CC's encoded path (-Users-venky-metrom)
  model TEXT,                        -- e.g. "claude-opus-4-6[1m]"
  effort TEXT,
  status TEXT DEFAULT 'active',      -- active, completed, failed, abandoned
  pinned INTEGER DEFAULT 0,
  pin_color TEXT,
  pin_order INTEGER,
  tags TEXT DEFAULT '[]',            -- JSON array
  total_cost_usd REAL DEFAULT 0,    -- from result.total_cost_usd (authoritative)
  total_input_tokens INTEGER DEFAULT 0,
  total_output_tokens INTEGER DEFAULT 0,
  total_cache_read INTEGER DEFAULT 0,
  total_cache_creation INTEGER DEFAULT 0,
  duration_ms INTEGER DEFAULT 0,
  num_turns INTEGER DEFAULT 0,
  git_branch TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME
);

CREATE TABLE tool_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT REFERENCES sessions(id),
  tool_id TEXT,                      -- toolu_... from CC
  tool_name TEXT,                    -- Read, Write, Edit, Bash, Grep, etc.
  target TEXT,                       -- file path or command
  status TEXT,                       -- running, done, error
  is_error INTEGER DEFAULT 0,
  duration_ms INTEGER,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE automations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT DEFAULT '⚡',
  prompt_template TEXT NOT NULL,
  variables TEXT DEFAULT '[]',
  pre_actions TEXT DEFAULT '[]',
  post_actions TEXT DEFAULT '[]',
  project_scope TEXT DEFAULT 'global',
  usage_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE claudemd_checkpoints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_path TEXT,
  content_hash TEXT,
  content_length INTEGER,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  note TEXT
);

-- Full-text search on session transcripts
CREATE VIRTUAL TABLE session_transcripts USING fts5(
  session_id,
  role,
  content,
  timestamp
);

CREATE INDEX idx_sessions_project ON sessions(project_path);
CREATE INDEX idx_sessions_updated ON sessions(updated_at DESC);
CREATE INDEX idx_sessions_pinned ON sessions(pinned, pin_order);
CREATE INDEX idx_sessions_cost ON sessions(total_cost_usd);
CREATE INDEX idx_tool_events_session ON tool_events(session_id);
```

## Session Sync Strategy

### On App Startup

Scan CC's session directories and hydrate C4's database:

```typescript
import fs from 'fs';
import path from 'path';
import readline from 'readline';

const CC_DIR = path.join(os.homedir(), '.claude');
const PROJECTS_DIR = path.join(CC_DIR, 'projects');

async function syncSessions(db: Database) {
  const projectDirs = fs.readdirSync(PROJECTS_DIR).filter(d =>
    fs.statSync(path.join(PROJECTS_DIR, d)).isDirectory()
  );

  for (const encodedPath of projectDirs) {
    const projectDir = path.join(PROJECTS_DIR, encodedPath);
    const sessionFiles = fs.readdirSync(projectDir).filter(f => f.endsWith('.jsonl'));

    for (const file of sessionFiles) {
      const sessionId = file.replace('.jsonl', '');
      const exists = db.prepare('SELECT 1 FROM sessions WHERE id = ?').get(sessionId);
      if (exists) continue;

      // Parse the JSONL to extract metadata
      const meta = await extractSessionMeta(path.join(projectDir, file), encodedPath);
      if (meta) {
        db.prepare(`
          INSERT INTO sessions (id, title, project_path, project_path_encoded, model, git_branch, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(meta.sessionId, meta.title, meta.projectPath, encodedPath, meta.model, meta.gitBranch, meta.createdAt, meta.updatedAt);
      }
    }
  }
}

async function extractSessionMeta(filePath: string, encodedPath: string) {
  const rl = readline.createInterface({ input: fs.createReadStream(filePath) });
  let firstUserPrompt: string | null = null;
  let model: string | null = null;
  let gitBranch: string | null = null;
  let sessionId: string | null = null;
  let createdAt: string | null = null;
  let updatedAt: string | null = null;

  for await (const line of rl) {
    try {
      const entry = JSON.parse(line);
      if (!sessionId && entry.sessionId) sessionId = entry.sessionId;
      if (!createdAt && entry.timestamp) createdAt = entry.timestamp;
      if (entry.timestamp) updatedAt = entry.timestamp; // last timestamp = updatedAt

      if (entry.type === 'user' && entry.message?.role === 'user' && !firstUserPrompt) {
        const content = entry.message.content;
        firstUserPrompt = typeof content === 'string'
          ? content.slice(0, 80)
          : content?.[0]?.text?.slice(0, 80) || 'Untitled session';
      }
      if (entry.type === 'assistant' && entry.message?.model && !model) {
        model = entry.message.model;
      }
      if (entry.gitBranch && !gitBranch) {
        gitBranch = entry.gitBranch;
      }
    } catch { continue; }
  }

  if (!sessionId) return null;

  // Decode project path: -Users-venky-metrom → /Users/venky/metrom
  const projectPath = '/' + encodedPath.replace(/^-/, '').replace(/-/g, '/');

  return {
    sessionId,
    title: firstUserPrompt || 'Untitled session',
    projectPath,
    model,
    gitBranch,
    createdAt,
    updatedAt,
  };
}
```

### On Session Events (Real-Time)

When the `result` event fires for an active session, update the DB:

```typescript
function onSessionResult(sessionId: string, resultEvent: any) {
  db.prepare(`
    UPDATE sessions SET
      total_cost_usd = total_cost_usd + ?,
      total_input_tokens = total_input_tokens + ?,
      total_output_tokens = total_output_tokens + ?,
      total_cache_read = total_cache_read + ?,
      total_cache_creation = total_cache_creation + ?,
      duration_ms = duration_ms + ?,
      num_turns = num_turns + ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    resultEvent.total_cost_usd,
    resultEvent.usage.input_tokens,
    resultEvent.usage.output_tokens,
    resultEvent.usage.cache_read_input_tokens || 0,
    resultEvent.usage.cache_creation_input_tokens || 0,
    resultEvent.duration_ms,
    resultEvent.num_turns,
    sessionId
  );
}
```

### Cost Tracking

Use `result.total_cost_usd` — this is the authoritative cost from CC. Do NOT estimate from token counts. CC's pricing includes cache tier pricing, service tier, and any promotions that are opaque to us.

For the intelligence dashboard, query:
```sql
-- Cost per day (last 30 days)
SELECT date(updated_at) as day, SUM(total_cost_usd) as cost
FROM sessions WHERE updated_at > date('now', '-30 days')
GROUP BY day ORDER BY day;

-- Cost per project
SELECT project_path, SUM(total_cost_usd) as cost, COUNT(*) as sessions
FROM sessions GROUP BY project_path ORDER BY cost DESC;

-- Cost per model
SELECT model, SUM(total_cost_usd) as cost, COUNT(*) as sessions
FROM sessions GROUP BY model ORDER BY cost DESC;
```

## Session Title Generation

Auto-generate from the first user prompt. Take first 80 characters, truncate at word boundary:

```typescript
function generateTitle(firstPrompt: string): string {
  if (firstPrompt.length <= 60) return firstPrompt;
  const truncated = firstPrompt.slice(0, 60);
  const lastSpace = truncated.lastIndexOf(' ');
  return (lastSpace > 30 ? truncated.slice(0, lastSpace) : truncated) + '...';
}
```

Title is editable in the UI — updates written to SQLite.

## Vibe Coding (Pinned Sessions)

Max 5 pinned sessions. Ordered by `pin_order` (1-5).

```typescript
function pinSession(db: Database, sessionId: string, color: string) {
  const count = db.prepare('SELECT COUNT(*) as n FROM sessions WHERE pinned = 1').get().n;
  if (count >= 5) throw new Error('Maximum 5 vibe sessions');
  db.prepare('UPDATE sessions SET pinned = 1, pin_color = ?, pin_order = ? WHERE id = ?')
    .run(color, count + 1, sessionId);
}

function unpinSession(db: Database, sessionId: string) {
  const session = db.prepare('SELECT pin_order FROM sessions WHERE id = ?').get(sessionId);
  db.prepare('UPDATE sessions SET pinned = 0, pin_color = NULL, pin_order = NULL WHERE id = ?').run(sessionId);
  // Reorder remaining pins to fill the gap
  db.prepare('UPDATE sessions SET pin_order = pin_order - 1 WHERE pinned = 1 AND pin_order > ?').run(session.pin_order);
}
```

## Full-Text Search

Index user and assistant content as conversations happen:

```typescript
function indexMessage(db: Database, sessionId: string, role: string, content: string) {
  db.prepare('INSERT INTO session_transcripts (session_id, role, content, timestamp) VALUES (?, ?, ?, datetime("now"))')
    .run(sessionId, role, content);
}

function searchSessions(db: Database, query: string): SearchResult[] {
  return db.prepare(`
    SELECT session_id, role,
      snippet(session_transcripts, 2, '<mark>', '</mark>', '...', 32) as snippet
    FROM session_transcripts
    WHERE content MATCH ?
    ORDER BY rank LIMIT 20
  `).all(query);
}
```

## CLAUDE.md Effectiveness Tracking

When CLAUDE.md changes (detected via file watcher on the project), hash the content and create a checkpoint:

```typescript
import crypto from 'crypto';

function checkpointClaudeMd(db: Database, projectPath: string, content: string) {
  const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
  const existing = db.prepare('SELECT 1 FROM claudemd_checkpoints WHERE project_path = ? AND content_hash = ?').get(projectPath, hash);
  if (existing) return; // no change
  db.prepare('INSERT INTO claudemd_checkpoints (project_path, content_hash, content_length) VALUES (?, ?, ?)').run(projectPath, hash, content.length);
}
```

Compare session metrics before/after each checkpoint in the dashboard.