# C4.code Implementation Handoff

## How to use this file

This file captures the full product context for C4.code (Claude Code Command Center). Use it in two ways:

### Option 1: As CLAUDE.md
Drop this file as `CLAUDE.md` in your c4code project root. Claude Code will read it automatically.

### Option 2: As a prompt to start fresh context
Paste the content below into a new Claude Code or Claude chat session when starting implementation work.

---

## Prompt: Starting a New Implementation Session

```
I'm building C4.code — a desktop application that provides a rich visual interface for Claude Code. Here's the complete context:

## What C4.code Is

A Codex-style agent workbench for Claude Code. Instead of raw terminal, users interact through structured UI:
- Left sidebar: sessions, skills, vibe pins, automations
- Center: rendered conversation (markdown, tool cards, artifacts)
- Right: artifact pane (code viewer, diff viewer, CLAUDE.md editor)

## Architecture

- Electron app (React 19 + Zustand + Tailwind CSS 4)
- Wraps CC CLI as subprocess: `claude -p --output-format stream-json`
- Parses NDJSON stream events into structured UI
- SQLite database for session metadata, cost tracking, automations
- simple-git for git integration

This inherits CC's auth, MCP servers, skills, CLAUDE.md, 1M context window, and all tool implementations for free.

## Key NDJSON Events to Parse

- assistant.text → Claude's response (streamed)
- assistant.thinking → Extended thinking
- tool_use → Tool invocation (Read/Write/Edit/Bash/Search/MCP)
- tool_result → Tool output
- usage → Token counts (input/output/cache)
- permission_request → Tool approval needed

## UX Design

Three-pane layout:
- LEFT (256px, collapsible): New Session button, Skills tree (.claude/skills/), References (pinned files + CLAUDE.md), Vibe Coding (max 5 pinned sessions), Recent sessions (grouped by time), Automations
- CENTER (flex): Chrome bar (model, effort, context gauge, Commit button), Conversation (user bubbles right-aligned, Claude responses left with avatar, tool cards color-coded by type, thinking blocks collapsible, artifact cards clickable), Input area (textarea, attach, voice, automation picker, send)
- RIGHT (480px, slides open): Code view (shiki highlighting), Diff view (unified, color-coded), Markdown view, CLAUDE.md editor (editable mode), artifact tabs

Tool card colors: Read=cyan, Write/Create=green, Edit=yellow, Bash=orange, Search=purple, MCP=blue

## Design Tokens

Background: #0c0c0c (primary), #141414 (surface), #1a1a1a (hover), #212121 (active)
Text: #e2e2e2 (primary), #a0a0a0 (secondary), #636363 (dim), #3d3d3d (faint)
Accent: #a78bfa (purple/Claude brand)
Font: Inter for sans, Berkeley Mono/JetBrains Mono for mono

## Stack

- electron (desktop shell)
- react 19 (UI)
- zustand (state)
- tailwind css 4 (styling)
- better-sqlite3 (session DB)
- simple-git (git integration)
- shiki (syntax highlighting)
- marked (markdown rendering)
- diff (diff computation)

## Shippable Increments (build in this order)

Ship 1: Conversation Shell — Electron + CC subprocess + NDJSON parser + basic conversation rendering
Ship 2: Session Sidebar — Session list, new session, switching/resume, SQLite
Ship 3: Artifact Pane — Code view, diff view, markdown view, clickable tool cards
Ship 4: Vibe Coding + Context Gauge — Pinned sessions, token usage bar, permission UI
Ship 5: Git Integration — Branch/status bar, commit dialog, branch switcher
Ship 6: Automations — Saved prompts, built-in workflows, custom creator
Ship 7: Workspace Context — Skills tree, references, CLAUDE.md editor
Ship 8: Intelligence Dashboard — Cost charts, token insights, session filters
Ship 9: Accessible Mode — Guided Mode, project templates, guardrails
Ship 10: Search + Replay — Full-text search, session replay viewer

## Current Task

I'm working on Ship [N]. Here's what I need to build:
[describe the specific increment you're working on]

## File Structure

c4code/
├── src/
│   ├── main/                    # Electron main process
│   │   ├── index.ts             # Entry point, window creation
│   │   ├── cc-process.ts        # CC subprocess manager
│   │   ├── stream-parser.ts     # NDJSON event parser
│   │   ├── session-db.ts        # SQLite session database
│   │   ├── git-integration.ts   # simple-git wrapper
│   │   └── automation-engine.ts # Automation execution
│   ├── renderer/                # React frontend
│   │   ├── App.tsx              # Root component
│   │   ├── stores/              # Zustand stores
│   │   │   ├── sessionStore.ts
│   │   │   ├── conversationStore.ts
│   │   │   └── settingsStore.ts
│   │   ├── components/
│   │   │   ├── Sidebar/
│   │   │   │   ├── Sidebar.tsx
│   │   │   │   ├── SessionList.tsx
│   │   │   │   ├── VibeSection.tsx
│   │   │   │   ├── SkillsTree.tsx
│   │   │   │   ├── ReferencesTree.tsx
│   │   │   │   └── AutomationsList.tsx
│   │   │   ├── Conversation/
│   │   │   │   ├── ConversationPane.tsx
│   │   │   │   ├── ChromeBar.tsx
│   │   │   │   ├── MessageBubble.tsx
│   │   │   │   ├── ToolCard.tsx
│   │   │   │   ├── ThinkingBlock.tsx
│   │   │   │   ├── ArtifactCard.tsx
│   │   │   │   ├── PermissionModal.tsx
│   │   │   │   ├── CostLine.tsx
│   │   │   │   ├── InputArea.tsx
│   │   │   │   └── ContextGauge.tsx
│   │   │   ├── Artifact/
│   │   │   │   ├── ArtifactPane.tsx
│   │   │   │   ├── CodeView.tsx
│   │   │   │   ├── DiffView.tsx
│   │   │   │   ├── MarkdownView.tsx
│   │   │   │   └── ClaudeMdEditor.tsx
│   │   │   ├── Git/
│   │   │   │   ├── CommitDialog.tsx
│   │   │   │   ├── BranchSelector.tsx
│   │   │   │   └── GitStatusBar.tsx
│   │   │   ├── Dashboard/
│   │   │   │   ├── Dashboard.tsx
│   │   │   │   ├── CostChart.tsx
│   │   │   │   ├── TokenStats.tsx
│   │   │   │   └── SessionHeatmap.tsx
│   │   │   └── Accessible/
│   │   │       ├── GuidedToolCard.tsx
│   │   │       └── TemplateGallery.tsx
│   │   └── lib/
│   │       ├── ipc.ts           # Typed IPC wrappers
│   │       └── themes.ts
│   ├── preload/
│   │   └── index.ts             # Secure IPC bridge
│   └── shared/
│       ├── types.ts             # Shared type definitions
│       └── events.ts            # Event type definitions
├── package.json
├── electron.vite.config.ts
├── tsconfig.json
├── tailwind.config.js
└── README.md
```

---

## Technical Spike Prompt

If you haven't done the technical spike yet, start a CC session and run:

```
I need to understand Claude Code's stream-json output format and session storage.

1. Run `claude -p --output-format stream-json` in a subprocess and capture the NDJSON output. Send it a simple prompt like "read package.json and tell me the project name". Document every event type and its shape.

2. Explore ~/.claude/ to understand how sessions are stored. List the files, read the JSON structures, and document the schema.

3. Test running multiple `claude -p` processes simultaneously — does it work? Any auth conflicts?

4. Test `claude -p --resume <session-id>` — what does --resume read from disk? Does stream-json work with --resume?

5. Document your findings in a file called SPIKE-RESULTS.md.
```
