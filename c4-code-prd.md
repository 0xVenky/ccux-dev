# C4.code — Claude Code Command Center
# Product Requirements Document v1.0

---

## 1. Product Definition

### What is C4.code?

C4.code is a desktop application that provides a rich visual interface for Claude Code. Instead of interacting with CC through a raw terminal, users interact through a Codex-style agent workbench where Claude's output is rendered as structured, beautiful content — clickable file links, collapsible tool-use cards, inline diffs, syntax-highlighted code, and rich markdown.

Under the hood, C4.code runs the Claude Code CLI as a headless subprocess via `--output-format stream-json`. Every CC capability — 1M context window, MCP servers, the skill system, CLAUDE.md, tool use (Read/Write/Edit/Bash/Search), permission management — works exactly as it does in the terminal, but rendered through a purpose-built UI.

### What C4.code is NOT

- Not a fork of Claude Code (wraps the CLI, doesn't reimplement it)
- Not a general IDE or code editor (CC does the editing)
- Not a terminal emulator (structured rendering, not terminal output)
- Not a replacement for Claude.ai (focused on CC's agentic coding workflow)

### One-line pitch

"The desktop app Claude Code should have shipped with."

---

## 2. Target Users

### Primary: CC Power Users (Launch)

Developers who use Claude Code daily for real engineering work. They run 5-20 CC sessions per day, juggle multiple projects, and spend $50-500+/month on CC. They live in the terminal but want visual context they can't get there: session management, cost visibility, diff previews, and multi-workstream organization.

**Key pain points:**
- Session management is manual (remembering IDs, typing /resume)
- No visibility into cost or token usage patterns
- Can't see diffs/code CC generates without opening files separately  
- Context switching between projects means losing mental state
- No way to search across past sessions

### Secondary: Teams Using CC (Post-Launch)

Engineering teams where multiple developers use CC. Team leads need visibility into usage patterns, cost allocation, and whether CLAUDE.md files are optimized.

### Tertiary: Non-Developer CC Users (Layer 3)

PMs, founders, analysts, and designers who want CC's power (file manipulation, code generation, data analysis, document creation) without terminal intimidation. They interact through a guided chat interface with templates and guardrails.

---

## 3. Architecture

### 3.1 Core Decision: CC CLI Subprocess (stream-json)

C4.code wraps the Claude Code CLI rather than calling the Anthropic API directly.

**How it works:**

```
C4.code spawns:
  claude -p --output-format stream-json [--resume <session-id>]

User prompt → C4.code writes to CC's stdin
CC processes → streams NDJSON events on stdout
C4.code parses → renders structured UI
```

**What this inherits for free:**
- Authentication (CC handles login, tokens, subscription validation)
- 1M context window (Opus 4.6, Sonnet 4.6 — CC manages model selection)
- MCP server connections (configured in CC's settings, available immediately)
- Skill system (.claude/skills/ loaded by CC automatically)
- CLAUDE.md (CC reads and applies it per-project)
- Tool implementations (Read, Write, Edit, Bash, Search, MCP tools)
- Permission management (CC's built-in permission flow)
- Context compaction (CC handles it automatically at ~83.5% usage)
- Session persistence (CC stores sessions in ~/.claude/)
- All slash commands (/compact, /model, /cost, /effort, /memory)

**What C4.code must handle:**
- Parsing the NDJSON stream into typed events
- Rendering events as structured UI (conversation, tool cards, artifacts)
- Managing multiple CC subprocesses (one per session/tab)
- Session metadata overlay (titles, tags, pins, cost tracking)
- Git integration via standard git CLI
- Automation system (saved prompts/workflows)

### 3.2 NDJSON Stream Events

CC's stream-json output emits these event types that C4.code must parse:

```
Event Types (expected — validate in technical spike):
─────────────────────────────────────────────────
assistant.text        → Claude's response text (streamed token by token)
assistant.thinking    → Extended thinking content
tool_use              → Tool invocation (name, input arguments)
tool_result           → Tool output (content, status)
system                → System messages (errors, warnings)
usage                 → Token counts (input, output, cache read/write)
permission_request    → Tool permission approval needed
session               → Session metadata (ID, model, project path)
```

### 3.3 Stack

```
┌─────────────────────────────────────────────┐
│              Electron App                    │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │     React + Tailwind + Zustand         │  │
│  │                                         │  │
│  │  Sidebar │ Conversation │ Artifact Pane │  │
│  └────────────────────────────────────────┘  │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │         Node.js Main Process            │  │
│  │                                         │  │
│  │  CC Process Manager (spawns claude -p)  │  │
│  │  NDJSON Stream Parser                   │  │
│  │  Session Database (SQLite)              │  │
│  │  Git Integration (simple-git)           │  │
│  │  Automation Engine                      │  │
│  └────────────────────────────────────────┘  │
└─────────────────────────────────────────────┘
```

**Key dependencies:**
- Electron (desktop shell, IPC between main/renderer)
- React 19 (UI rendering)
- Zustand (state management)
- Tailwind CSS 4 (styling)
- better-sqlite3 (session database)
- simple-git (git integration)
- shiki (syntax highlighting in artifact pane)
- marked (markdown rendering)
- diff (diff computation for artifact pane)

---

## 4. UX Specification

### 4.1 Layout: Three-Pane Design

```
┌──────────┬──────────────────────┬─────────────┐
│          │                      │             │
│  LEFT    │      CENTER          │   RIGHT     │
│  SIDEBAR │    CONVERSATION      │  ARTIFACT   │
│          │                      │   PANE      │
│ 256px    │     flexible         │  480px      │
│ (toggle) │                      │  (toggle)   │
│          │                      │             │
├──────────┴──────────────────────┴─────────────┤
│                 STATUS BAR                     │
└────────────────────────────────────────────────┘
```

### 4.2 Left Sidebar (256px, collapsible with Cmd+B)

**Section 1: New Session + Search**

"New session" button at top. Opens a dialog:
- Project directory picker (defaults to last used, or current git root)
- Model selector (sonnet-4, opus-4, opus-4 [1m])
- Effort level (low, medium, high, max)
- Optional: skill profile selection
- Optional: automation template selection

Below button: session search input (filters across all sessions by title, project name, or full-text content).

**Section 2: Workspace Context**

Two collapsible tree sections:

Skills: reads `.claude/skills/` from the active session's project directory. Lists each skill file with a colored icon. Click to view in artifact pane. These are read-only in the sidebar (editing happens in the artifact pane or in your editor).

References: user-pinned files relevant to the current project. CLAUDE.md is always pinned first and marked as editable. Other files (specs, type definitions, configs) can be pinned via right-click in artifact pane or drag-and-drop. Click to preview in artifact pane.

**Section 3: Vibe Coding (Pinned Sessions)**

Up to 5 pinned sessions representing active workstreams. Header shows count: "VIBE CODING 3/5".

Each entry shows:
- Session title (editable)
- Project name
- Active/idle status indicator (colored dot)
- Colored left border matching a user-chosen accent

Pin from: right-click any session → "Pin to Vibe." Unpin by right-click → "Unpin."

Clicking a pinned session switches the conversation pane to that session. If the session's CC process is idle, it resumes. If running, it switches view.

**Section 4: Recent Sessions**

Chronological list grouped by time (Today, This Week, This Month, Older). Each entry:
- Session title (auto-generated from first prompt, editable)
- Project name (dim)
- Relative timestamp ("2h ago", "yesterday")

Right-click menu: Pin to Vibe, Rename, Delete, Copy Session ID, Open Project in Finder/Terminal.

**Section 5: Automations**

List of saved automation workflows (see Section 6 for full spec). Each shows name and trigger description. Click to view/edit. "+" button to create new automation.

**Section 6: Footer**

Session count. Settings gear. Link to Intelligence Dashboard (when available).

### 4.3 Center Pane: Conversation

The primary interface. Renders CC's stream-json output as a structured conversation.

**Top Chrome Bar:**

Left side: Hamburger menu (if sidebar collapsed). Session title (editable inline). Project name badge.

Center: Model indicator with colored dot (e.g., "opus-4 [1m]"). Effort level badge.

Right side: Context gauge (visual bar showing token usage against 1M window, color-coded green/yellow/red). Hand-off button (opens project in terminal with CC session). Commit button (opens git commit dialog).

**Conversation Flow:**

User messages render as right-aligned bubbles (light surface background, white text). User's prompt text, with any attached files shown as chips below.

Assistant messages render left-aligned with Claude avatar:

1. **Thinking blocks**: Collapsible section with purple accent. Shows "Thinking..." header with animated dots. Collapsed by default, shows first ~60 chars. Click to expand full thinking text in italic, dimmed color.

2. **Response text**: Rendered markdown — bold, inline code (cyan on dark surface), headings, numbered lists. Links are clickable (file paths open in artifact pane, URLs open in browser).

3. **Tool use blocks**: Rendered as compact cards within the conversation flow:

```
┌─ Read ──────────────────────────────────────┐
│ 📖 src/distributor.ts                  142 ln │
└─────────────────────────────────────────────┘

┌─ Edit ──────────────────────────────────────┐
│ ✏️ src/distributor.ts              +12 -4    │
│                                    view →    │
└─────────────────────────────────────────────┘

┌─ Bash ──────────────────────────────────────┐
│ ▶ npm test -- --grep "reward"               │
│   ✓ 14 tests passed                         │
│                              expand output → │
└─────────────────────────────────────────────┘

┌─ Create ────────────────────────────────────┐
│ ✦ src/utils/kpi.ts                   58 ln  │
│                                    view →    │
└─────────────────────────────────────────────┘
```

Color coding: Read = cyan, Write/Create = green, Edit = yellow, Bash = orange, Search = purple, MCP tools = blue.

Tool cards with file modifications (Create, Edit, Write) are clickable — opens the artifact pane with the code or diff.

Bash tool cards are expandable — collapsed shows command + summary, expanded shows full output in a monospace scrollable block.

4. **Artifact cards**: When CC generates something worth previewing (new file, edited file, markdown doc), an artifact card appears below the tool blocks:

```
┌─────────────────────────────────────────────┐
│  📄  src/utils/kpi.ts                        │
│  TypeScript · 58 lines · Click to view     → │
└─────────────────────────────────────────────┘
```

Clicking opens the artifact in the right pane.

5. **Permission requests**: When CC needs tool approval, a modal card appears inline:

```
┌─ Permission Required ───────────────────────┐
│                                              │
│  Claude wants to run:                        │
│  ┌──────────────────────────────────────┐   │
│  │ rm -rf dist/ && npm run build       │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  [Allow]  [Deny]  [Always allow bash]        │
└──────────────────────────────────────────────┘
```

6. **Cost line**: After each assistant turn, a subtle line shows token usage:

```
  ↑ 4,218  ↓ 34,012  cache: 12,340 read  $0.47
```

**Input Area (bottom of conversation pane):**

Rounded textarea matching Claude web's input style. Placeholder: "Message Claude Code..."

Below textarea row: 
- Left: Attach file button, Voice input button, Automation picker (dropdown of saved automations)
- Right: Model quick-switch, Effort toggle, Send button

Slash commands typed in the input are intercepted and sent to CC as-is (/compact, /model, /cost, /effort, /memory, /config). C4.code can also intercept certain commands to update its own UI state (e.g., after /model, update the model indicator in the chrome bar).

**Session Start Indicator:**

When a new session begins or is resumed, a centered dim line shows:
```
─── session started · ~/metrom · opus-4 [1m] · medium effort ───
```

**Empty State:**

When no session is active, the conversation pane shows a centered welcome:
```
C4.code
Claude Code Command Center

Start a new session or select one from the sidebar.

[New Session]     [Resume Last]

Recent:
  Refactor reward distributor (metrom, 2h ago)
  Burn rate websocket (pinkfire, yesterday)
```

### 4.4 Right Pane: Artifact Viewer (480px, toggle with Cmd+\)

Slides open when user clicks a tool card, artifact card, or sidebar file. Slides closed with Escape or close button.

**Header:**
- File type badge (TYPESCRIPT, DIFF, MARKDOWN, etc.) with color
- File path in monospace
- For diffs: +N -N change summary
- Artifact tabs (when multiple artifacts in one response)
- Close button

**Content types:**

Code view: Syntax-highlighted via shiki. Line numbers. Hover-to-highlight lines. Read-only. Monospace font matching terminal aesthetic.

Diff view: Unified diff with:
- Line numbers for both sides
- Green background + left border for additions
- Red background + left border for deletions
- Context lines in dim
- Hunk navigation (keyboard: ]c / [c)

Markdown view: Rendered markdown with proper heading hierarchy, code blocks (syntax highlighted), tables, and links.

CLAUDE.md editor: Special mode for the project's CLAUDE.md. Renders as a code editor (monospace, line numbers) that is editable. Save button persists changes to the filesystem. CC picks up changes on the next interaction.

**Footer:**
- Copy button (copies file content to clipboard)
- Open in $EDITOR (launches the file in the user's configured editor)
- For diffs: Apply button (if relevant)

### 4.5 Status Bar (28px, bottom)

Left section:
- Process state indicator (green dot = running, gray = idle, red = dead/error)
- Current working directory
- Git branch name + dirty state (+N added, ~N modified)

Right section:
- Session ID (truncated)
- Quick actions: /compact, /model (as clickable labels that insert the command)

### 4.6 Keyboard Shortcuts

```
Global:
  Cmd+N            New session
  Cmd+B            Toggle sidebar
  Cmd+\            Toggle artifact pane  
  Cmd+D            Open intelligence dashboard (when available)
  Cmd+K            Command palette
  Cmd+1..5         Switch to Vibe session 1-5
  Cmd+,            Settings
  Cmd+Enter        Send message
  Escape           Close artifact pane / cancel

Conversation:
  Up/Down          Scroll conversation
  Cmd+Shift+C      Copy last code block
  Cmd+.            Interrupt CC (sends interrupt signal to subprocess)

Artifact pane:
  ]c / [c          Next/prev diff hunk
  ]f / [f          Next/prev file (multi-file diffs)
  Cmd+S            Save (in CLAUDE.md editor mode)
```

---

## 5. Feature: Git Integration

### 5.1 Status Bar Git Context

C4.code reads git status from the active session's project directory using simple-git. Displays in status bar:
- Current branch name
- Dirty file count: +N (untracked/added), ~N (modified), -N (deleted)
- Updates on file change events (via chokidar file watcher on .git directory)

### 5.2 Commit Button

Located in the conversation chrome bar. Opens a commit dialog:

```
┌─ Commit Changes ─────────────────────────────┐
│                                                │
│  Branch: main                                  │
│                                                │
│  Staged Changes:                               │
│  ┌──────────────────────────────────────────┐ │
│  │ ☑ src/distributor.ts        modified     │ │
│  │ ☑ src/utils/kpi.ts          new file     │ │
│  │ ☑ src/calculator.ts         modified     │ │
│  │ ☐ test/distributor.test.ts  modified     │ │
│  └──────────────────────────────────────────┘ │
│                                                │
│  Commit message:                               │
│  ┌──────────────────────────────────────────┐ │
│  │ refactor: use KPI scores in reward dist  │ │
│  └──────────────────────────────────────────┘ │
│  [Generate message with Claude]                │
│                                                │
│  [Cancel]                    [Commit & Push]   │
└────────────────────────────────────────────────┘
```

"Generate message with Claude" sends the diff to CC with a prompt asking for a conventional commit message. Populates the commit message field.

File checkboxes control staging (git add/unstage).

"Commit & Push" runs git commit + git push. "Commit" only commits locally.

### 5.3 Branch Selector

Clicking the branch name in the status bar opens a dropdown:
- List of local branches
- Search/filter
- Switch branch (runs git checkout)
- Create new branch

---

## 6. Feature: Automations

Automations are saved prompt workflows that users can trigger with one click.

### 6.1 What is an Automation?

An automation is a saved prompt template with optional:
- Pre-prompt context (files to read first, instructions to prepend)
- Post-prompt actions (auto-commit after CC finishes, run a test suite)
- Variables (placeholders the user fills in at trigger time)

### 6.2 Data Model

```json
{
  "id": "auto_001",
  "name": "Code Review",
  "description": "Review staged changes for bugs, style issues, and security",
  "icon": "🔍",
  "prompt_template": "Review the following git diff for bugs, style issues, security vulnerabilities, and suggest improvements:\n\n{{git_diff}}",
  "variables": [
    {
      "name": "git_diff",
      "type": "auto",
      "source": "git_staged_diff"
    }
  ],
  "pre_actions": [],
  "post_actions": [],
  "project_scope": "global"
}
```

### 6.3 Built-in Automations (Ship with C4.code)

1. **Code Review** — Reviews staged git changes. Auto-populates diff.
2. **Write Tests** — "Write comprehensive tests for {{file_path}}." User picks a file.
3. **Explain Codebase** — "Give me a high-level overview of this project's architecture." Reads from project root.
4. **Fix Build** — "The build is failing. Here's the error: {{error}}. Fix it." User pastes error or auto-captures from last bash output.
5. **Commit Message** — "Generate a conventional commit message for these changes: {{git_diff}}."
6. **Refactor** — "Refactor {{file_path}} to improve readability, reduce duplication, and follow best practices."
7. **Security Audit** — "Audit {{file_path}} for security vulnerabilities including injection, auth issues, and data exposure."

### 6.4 Custom Automations

Users create custom automations via the sidebar "+" button or Settings > Automations.

Creation UI:
- Name and icon
- Prompt template with {{variable}} placeholders
- Variable configuration:
  - `text`: user enters at trigger time
  - `file_picker`: user selects a file from project
  - `auto:git_staged_diff`: auto-populated from git diff --staged
  - `auto:git_log_5`: auto-populated from last 5 git log entries
  - `auto:last_error`: auto-populated from last failed bash tool output
  - `auto:clipboard`: auto-populated from system clipboard
- Pre-actions: read specific files, set model/effort
- Post-actions: auto-commit, run command, copy output to clipboard
- Scope: global (available in all projects) or project-specific

### 6.5 Triggering Automations

Three ways to trigger:
1. Click in the sidebar Automations section
2. Use the automation picker dropdown in the input area
3. Command palette (Cmd+K → type automation name)

When triggered: if the automation has user-input variables, a small dialog appears asking the user to fill them. Auto variables are populated automatically. Then the assembled prompt is sent to CC.

---

## 7. Feature: Session Intelligence (Layer 2)

### 7.1 Session Database

SQLite database at `~/.config/c4code/sessions.db`.

**Schema:**

```sql
-- Core session data (augments CC's native session storage)
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,           -- CC session ID
  title TEXT,                     -- User-editable title
  project_path TEXT,              -- Absolute path to project directory
  model TEXT,                     -- Model used (opus-4, sonnet-4, etc.)
  effort TEXT,                    -- Effort level
  status TEXT,                    -- active, completed, failed, abandoned
  pinned INTEGER DEFAULT 0,       -- Vibe coding pin (0/1)
  pin_color TEXT,                 -- Hex color for pin accent
  tags TEXT,                      -- JSON array of user tags
  created_at DATETIME,
  updated_at DATETIME,
  completed_at DATETIME
);

-- Token and cost tracking per session
CREATE TABLE usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT REFERENCES sessions(id),
  timestamp DATETIME,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cache_read_tokens INTEGER,
  cache_write_tokens INTEGER,
  estimated_cost REAL,
  model TEXT
);

-- Tool usage tracking
CREATE TABLE tool_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT REFERENCES sessions(id),
  timestamp DATETIME,
  tool_name TEXT,                 -- Read, Write, Edit, Bash, Search, MCP tool names
  target TEXT,                    -- File path or command
  detail TEXT,                   -- Additional info (+12 -4, exit code, etc.)
  duration_ms INTEGER
);

-- Automations
CREATE TABLE automations (
  id TEXT PRIMARY KEY,
  name TEXT,
  description TEXT,
  icon TEXT,
  prompt_template TEXT,
  variables TEXT,                 -- JSON
  pre_actions TEXT,               -- JSON
  post_actions TEXT,              -- JSON
  project_scope TEXT,             -- 'global' or project path
  usage_count INTEGER DEFAULT 0,
  created_at DATETIME,
  updated_at DATETIME
);

-- Full-text search index for session transcripts
CREATE VIRTUAL TABLE session_transcripts USING fts5(
  session_id,
  role,
  content,
  timestamp
);
```

### 7.2 Intelligence Dashboard

Accessible via Cmd+D or sidebar footer link. Replaces the conversation pane with a full-screen dashboard.

**Cost Overview Card:**
- Daily/weekly/monthly spend with sparkline
- Cost per project breakdown (horizontal bar chart)
- Cost per model (Sonnet vs Opus)
- Projected monthly spend based on trailing 7-day average

**Token Efficiency Card:**
- Average tokens per session by project
- Input vs output ratio
- Cache hit rate trend
- Compaction frequency (how often sessions hit the context limit)

**Session Analytics Card:**
- Sessions per day heatmap (GitHub contribution graph style)
- Average session duration
- Completion rate (completed vs abandoned)
- Most-edited files across all sessions

**Model Usage Card:**
- Distribution pie chart (which models, what % of time)
- Cost per model with efficiency comparison
- Recommendation: "You used Opus for 12 sessions this week that Sonnet could have handled. Potential savings: $24"

**CLAUDE.md Effectiveness Tracker:**
- Timeline of CLAUDE.md edits (checkpoints)
- Before/after metrics per checkpoint: avg session length, token usage, compaction frequency
- "After adding reward types context on March 10, metrom sessions got 28% shorter"

### 7.3 Session Filters

Advanced filtering available in the session list and dashboard:
- By project (multi-select)
- By date range (date picker)
- By model (dropdown)
- By cost range (slider: $0-1, $1-5, $5-20, $20+)
- By status (active, completed, failed, abandoned)
- By tags (user-defined)
- By tool type ("sessions that ran bash", "sessions with 10+ file edits")
- Full-text search across transcripts

### 7.4 Weekly Digest

Optional in-app notification (card in sidebar footer) shown every Monday:

"Last week: 23 sessions across 4 projects. Total cost: $47.20. Most active project: metrom (14 sessions, $28.40). You compacted 8 times — try being more specific with file paths in prompts. Cache hit rate improved 12% after your CLAUDE.md update on Wednesday."

---

## 8. Feature: Accessible Mode (Layer 3)

### 8.1 Mode Toggle

In Settings > Interface: "Developer Mode" (default) or "Guided Mode."

Guided Mode changes the center pane presentation but the underlying engine is identical (CC subprocess with stream-json). The right pane and sidebar work the same way.

### 8.2 How Guided Mode Differs

**Input area:**
- Same rounded textarea, but with suggested prompts above it:
  "What would you like to build?", "Analyze a file", "Help me write a document"
- File drop zone: drag-and-drop files directly onto the input area
- No slash commands visible (model/effort controls are always-visible UI elements instead)

**Tool use rendering:**
- Instead of compact tool cards, Guided Mode shows friendly progress cards:

```
Developer Mode:
┌─ Read ──────────────────────────────────────┐
│ 📖 src/distributor.ts                  142 ln │
└─────────────────────────────────────────────┘

Guided Mode:
┌─────────────────────────────────────────────┐
│  📖 Reading your code...                     │
│  distributor.ts — 142 lines                  │
│  ✓ Done                                      │
└─────────────────────────────────────────────┘
```

```
Developer Mode:
┌─ Bash ──────────────────────────────────────┐
│ ▶ npm test -- --grep "reward"               │
│   ✓ 14 tests passed                         │
└─────────────────────────────────────────────┘

Guided Mode:
┌─────────────────────────────────────────────┐
│  🧪 Running tests...                         │
│  All 14 tests passed ✓                       │
│  [Show details]                              │
└─────────────────────────────────────────────┘
```

- "Show details" expands to show the raw tool info
- Bash commands are hidden by default — only the result summary shows
- Permission requests use friendlier language: "Claude wants to make changes to your files. Allow?"

**Artifacts:**
- Auto-open: the artifact pane opens automatically for every file CC creates or modifies (in dev mode, the user clicks to open)
- For HTML files: render a live preview instead of code
- For images: display inline in conversation

**Thinking blocks:**
- Hidden entirely in Guided Mode (no "thinking" disclosure)

**Cost/token info:**
- Hidden in Guided Mode (no cost line after each turn, no context gauge)
- Available behind Settings > Usage if the user seeks it out

### 8.3 Project Templates

Pre-configured starting points shown in the empty state and in "New Session" dialog.

Each template includes:
- A display name, description, and icon
- A pre-written CLAUDE.md tailored to the use case
- A starter prompt (or prompt sequence)
- Recommended model and effort level
- Permission preset (e.g., "full access" for trusted templates, "ask first" for others)

**Built-in templates:**

1. **Build a Landing Page**
   - CLAUDE.md: "You are building a modern landing page. Use HTML, CSS, and JavaScript. Create responsive designs. Use semantic HTML."
   - Starter: "I want to build a landing page for [describe your product]. Include a hero section, features, pricing, and a call to action."
   - Model: sonnet-4, effort: medium

2. **Analyze a Dataset**
   - CLAUDE.md: "You are a data analyst. When given a CSV or Excel file, explore it, identify patterns, generate summary statistics, and create visualizations."
   - Starter: "Analyze the data I'm about to share. Give me a summary of key findings, interesting patterns, and any anomalies."
   - Drop zone prompt: "Drop your CSV, Excel, or JSON file here"
   - Model: opus-4, effort: medium

3. **Write a PRD**
   - CLAUDE.md: "You are a senior product manager. Write clear, structured PRDs with user stories, acceptance criteria, and technical considerations."
   - Starter: "Help me write a PRD for [product/feature]. Start by asking me about the problem, target users, and key requirements."
   - Model: opus-4, effort: high

4. **Review My Code**
   - CLAUDE.md: "You are a senior code reviewer. Review for bugs, security issues, performance problems, and style inconsistencies."
   - Starter: opens file picker
   - Model: sonnet-4, effort: medium

5. **Automate a Task**
   - CLAUDE.md: "You are a workflow automation expert. Build scripts, cron jobs, and automation tools. Explain what you're doing at each step."
   - Starter: "Describe the task you want to automate. I'll build a script for it."
   - Model: sonnet-4, effort: medium

6. **Explore a Codebase**
   - CLAUDE.md: "You are onboarding to a new codebase. Explore the project structure, key files, dependencies, and architecture. Create a summary document."
   - Starter: "Give me a tour of this codebase. What does it do, how is it structured, and what are the key files?"
   - Opens project directory picker
   - Model: opus-4 [1m], effort: medium

### 8.4 Permission Guardrails

Guided Mode applies more conservative defaults:

| Action | Dev Mode | Guided Mode |
|--------|----------|-------------|
| File reads | Allow all | Allow all |
| File writes (in project dir) | Allow all | Allow all |
| Bash (read-only: ls, cat, grep, git status) | Allow all | Allow all |
| Bash (state-changing: npm install, git commit) | Allow all | Ask with friendly explanation |
| Bash (destructive: rm, drop, truncate) | Ask | Ask with warning |
| Actions outside project dir | Ask | Block with explanation |
| MCP tool calls | Allow configured | Ask with explanation |

---

## 9. Shippable Increments

Each increment is independently useful. Users can start using C4.code from Ship 1.

### Ship 1: Conversation Shell

**What ships:** An Electron app that spawns `claude -p --output-format stream-json`, renders the conversation as structured UI (user messages, assistant text, basic tool use cards), and lets you chat with CC.

**What users get:** A better-looking way to talk to CC than the terminal. Markdown rendering, collapsible thinking blocks, colored tool cards. One session at a time.

**Components:**
- Electron shell with single-window layout
- CC process manager (spawn, stdin write, stdout parse)
- NDJSON stream parser (text, thinking, tool_use, tool_result, usage events)
- Conversation renderer (user bubbles, assistant messages, tool cards)
- Input area with send button
- Basic chrome bar (model indicator, session info)
- Status bar (process state, working directory)
- Cost line after each turn (parsed from usage events)

**What's NOT included:** No sidebar, no artifact pane, no session switching, no git, no automations.

### Ship 2: Session Sidebar

**What ships:** Left sidebar with session list. New session creation. Session switching (resume).

**What users get:** Visual session management. See all past sessions, click to resume, never type a session ID again.

**Components:**
- Left sidebar (collapsible)
- SQLite session database (schema: sessions table)
- Session list reading from ~/.claude/ + C4 metadata
- New session dialog (project dir, model, effort)
- Session switching (spawns new CC process with --resume)
- Session title auto-generation (from first prompt)
- Grouped by time (Today, This Week, Older)

### Ship 3: Artifact Pane

**What ships:** Right pane that opens when clicking tool cards. Shows code (syntax highlighted) and diffs.

**What users get:** See what CC created or changed without opening files manually. Inline diffs for every edit.

**Components:**
- Right pane (slides open/closed)
- Code view with shiki syntax highlighting + line numbers
- Diff view (unified, color-coded, with line numbers)
- Markdown view (for .md files)
- Artifact tabs (multiple artifacts per response)
- Footer: Copy, Open in $EDITOR
- File content retrieval (read files from disk based on tool_use target paths)

### Ship 4: Vibe Coding + Context Gauge

**What ships:** Pinned sessions in sidebar. Context window gauge. Permission handling UI.

**What users get:** Pin up to 5 active workstreams. See how full the 1M context window is. Approve/deny tool permissions in-app.

**Components:**
- Vibe Coding section in sidebar (pin/unpin, colored accents, max 5)
- Context gauge in chrome bar (token usage bar, color-coded)
- Permission request modal (inline in conversation, Allow/Deny/Always)
- Session metadata: pin status, pin color stored in SQLite

### Ship 5: Git Integration

**What ships:** Git branch + status in status bar. Commit dialog with staging. Branch switcher.

**What users get:** Git context always visible. Commit CC's changes without leaving C4.code. Generate commit messages with Claude.

**Components:**
- simple-git integration in main process
- Status bar: branch name, dirty file count
- Commit dialog (file staging checkboxes, commit message input, generate with Claude)
- Branch selector dropdown
- File watcher on .git directory for real-time updates

### Ship 6: Automations

**What ships:** Saved prompt workflows. Built-in automations (Code Review, Write Tests, etc.). Custom automation creator.

**What users get:** One-click workflows for common tasks. Stop re-typing the same prompts. Template variables auto-populate.

**Components:**
- Automations section in sidebar
- 7 built-in automations (see Section 6.3)
- Custom automation creation UI
- Variable system (text input, file picker, auto-populated)
- Automation trigger (sidebar click, input area dropdown, Cmd+K)
- Automations table in SQLite

### Ship 7: Workspace Context

**What ships:** Skills tree and References section in sidebar. CLAUDE.md editing in artifact pane.

**What users get:** See and manage .claude/skills/ visually. Pin reference files. Edit CLAUDE.md without leaving the app.

**Components:**
- Skills tree (reads .claude/skills/ directory)
- References section (user-pinned files, CLAUDE.md always first)
- CLAUDE.md editor mode in artifact pane (editable, saves to disk)
- File pin/unpin mechanism

### Ship 8: Intelligence Dashboard

**What ships:** Full analytics dashboard. Cost tracking, token insights, session filters, CLAUDE.md tracker.

**What users get:** Know where their money goes. Optimize CC usage. Track CLAUDE.md effectiveness.

**Components:**
- Dashboard view (replaces conversation pane)
- Cost charts (daily/weekly/monthly, per-project, per-model)
- Token efficiency metrics
- Session heatmap
- CLAUDE.md checkpoint timeline
- Session filters (project, date, model, cost, status, tags)
- Full-text session search (FTS5)
- Usage and tool_events tables in SQLite
- Weekly digest card

### Ship 9: Accessible Mode

**What ships:** Guided Mode toggle. Friendly tool rendering. Project templates. Permission guardrails.

**What users get:** Non-developers can use CC through a guided interface with templates, no terminal knowledge required.

**Components:**
- Mode toggle in Settings
- Guided tool card rendering (friendly language, progress indicators)
- Hidden thinking blocks and cost info
- 6 built-in project templates
- Template gallery in empty state
- Permission guardrails (conservative defaults)
- File drop zone in input area

### Ship 10: Search + Session Replay

**What ships:** Full-text search across all sessions. Session replay viewer.

**What users get:** Find any past conversation. Step through completed sessions interaction by interaction.

**Components:**
- Session search (FTS5 across transcripts)
- Search results UI (snippets with highlighting)
- Session replay viewer (step-by-step playback of a completed session)
- Conversation transcript storage in SQLite

---

## 10. Technical Spike Requirements

Before writing any app code, validate these assumptions:

### Spike 1: CC Stream-JSON Output (CRITICAL)

```bash
# Test: Can we get structured output from CC?
claude -p --output-format stream-json

# Questions to answer:
# 1. What event types does the NDJSON stream emit?
# 2. Does it include tool_use with full arguments?
# 3. Does it include tool_result with full output?
# 4. Does it include thinking blocks?
# 5. Does it include token usage per turn?
# 6. How does --resume work with stream-json?
# 7. How do permission requests surface in the stream?
# 8. Can we write prompts to stdin while reading stream from stdout?
# 9. What happens when CC auto-compacts — is there a stream event?
```

### Spike 2: CC Session Storage

```bash
# Test: What does CC store on disk?
ls -la ~/.claude/
find ~/.claude/ -name "*.json" | head -20

# Questions to answer:
# 1. Where are sessions stored? Format?
# 2. Can we list all sessions with metadata?
# 3. Is conversation history stored? In what format?
# 4. Can we get session ID, model, project path from the files?
# 5. What does --resume actually read from disk?
```

### Spike 3: CC Subprocess Management

```bash
# Test: Can we manage CC as a long-running subprocess?

# Questions to answer:
# 1. Does CC handle SIGINT gracefully (interrupt mid-response)?
# 2. Can we run multiple CC processes simultaneously (one per session)?
# 3. What's the memory footprint of a CC process?
# 4. How does CC behave when stdin is a pipe vs a TTY?
# 5. Does CC support --permission-mode flags for automated approval?
```

---

## 11. Settings

### App Settings

```yaml
appearance:
  theme: "dark"              # dark, light, system
  font_family: "Berkeley Mono"
  font_size: 13
  sidebar_width: 256
  artifact_pane_width: 480

behavior:
  default_model: "opus-4"
  default_effort: "medium"
  default_mode: "developer"   # developer, guided
  auto_open_artifacts: false   # true in guided mode
  show_cost_per_turn: true     # false in guided mode
  show_thinking_blocks: true   # false in guided mode

claude_code:
  cli_path: "claude"           # path to CC binary
  extra_flags: []              # additional flags passed to CC

git:
  auto_stage: false            # auto-stage files CC modifies
  default_push: false          # push after commit by default
  commit_message_model: "sonnet-4"  # model for generating commit messages

keyboard:
  # All shortcuts customizable
  toggle_sidebar: "Cmd+B"
  toggle_artifact: "Cmd+\\"
  new_session: "Cmd+N"
  command_palette: "Cmd+K"
  send_message: "Cmd+Enter"
```

---

## 12. Design Tokens

```
Background:
  bg-primary:     #0c0c0c
  bg-surface:     #141414
  bg-hover:       #1a1a1a
  bg-active:      #212121

Text:
  text-primary:   #e2e2e2
  text-secondary: #a0a0a0
  text-dim:       #636363
  text-faint:     #3d3d3d

Accent:
  accent:         #a78bfa  (purple — Claude brand)
  accent-dim:     #7c5cbf

Tool colors:
  tool-read:      #6bc5c5  (cyan)
  tool-write:     #6ec99a  (green)
  tool-edit:      #d4a856  (yellow)
  tool-bash:      #c9895a  (orange)
  tool-search:    #a78bfa  (purple)
  tool-mcp:       #5b9bd5  (blue)

Status:
  status-running: #6ec99a  (green)
  status-idle:    #636363  (gray)
  status-error:   #e06c75  (red)
  status-warning: #d4a856  (yellow)

Border:
  border-primary: #232323
  border-subtle:  #1b1b1b

Font:
  font-sans:  'Inter', -apple-system, sans-serif
  font-mono:  'Berkeley Mono', 'JetBrains Mono', monospace
```

---

## 13. Naming and Branding

**Name:** C4.code

**Full name:** Claude Code Command Center

**CLI command:** `c4` (for future CLI companion)

**Tagline:** "The desktop app Claude Code should have shipped with."

**Brand voice:** Precise, confident, developer-native. Not corporate, not cute. Think Bloomberg Terminal meets Linear.

---

## 14. Open Questions

1. **CC stream-json completeness.** The entire architecture depends on stream-json providing all the events listed in Section 3.2. If certain events (like permission requests or session metadata) aren't in the stream, we need fallback strategies. The technical spike must validate this before any UI code is written.

2. **CC version pinning.** C4.code depends on CC's CLI interface. Need to declare a minimum CC version and handle graceful degradation when users have older versions. Add a startup check that verifies `claude --version` meets minimum requirements.

3. **Multiple simultaneous CC processes.** Each Vibe session needs its own CC subprocess. Need to validate that running 5 CC processes simultaneously is viable (memory, CPU, API rate limits). If not, implement process pooling with suspend/resume.

4. **Auth inheritance.** When C4.code spawns `claude -p`, does it inherit the user's CC authentication? Needs validation in spike. If not, C4.code may need to handle OAuth flow.

5. **MCP server state.** Are MCP servers configured globally or per-session in CC? Can C4.code pass MCP configuration to CC at spawn time? Or does it inherit from CC's global config?

6. **Accessible Mode scope.** Layer 3 is specced fully here but is a significant effort. Validate demand before building — can be validated by tracking whether existing users ever switch to Guided Mode (ship as a hidden toggle first, measure).

7. **Licensing.** MIT for open source. Need to verify that wrapping CC CLI doesn't violate Anthropic's terms of service for CC.
