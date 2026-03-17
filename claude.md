# C4.code — Claude Code Command Center

## What This Project Is

A desktop app (Electron) that wraps Claude Code CLI as a headless subprocess and renders the conversation as a rich structured UI — like OpenAI Codex, but for Claude Code.

Three-pane layout: sidebar (sessions, skills, automations) | conversation (rendered CC output) | artifact pane (code, diffs, markdown).

## Architecture

CC CLI subprocess via `claude -p --output-format stream-json --verbose --include-partial-messages`.
Parse NDJSON from stdout. Write user prompts to stdin.
SQLite for session metadata, cost tracking, automations.
simple-git for git integration.

This inherits CC's auth, MCP servers, skills, CLAUDE.md, 1M context, and all tools for free.

## Stream-JSON Event Types (6 types, route on `type` field)

1. `system` — FIRST event. Has session_id, model, cwd, tools[], skills[], mcp_servers[].
2. `assistant` — message.content is an ARRAY of mixed blocks: {type:"text"}, {type:"thinking"}, {type:"tool_use"}. stop_reason: null|"end_turn"|"tool_use". message.usage has token counts.
3. `user` — Tool results: message.content[{type:"tool_result", content, is_error, tool_use_id}].
4. `stream_event` — Token-by-token deltas. event.event has: message_start, content_block_start, content_block_delta (text_delta, thinking_delta), content_block_stop, message_delta, message_stop.
5. `rate_limit_event` — Rate limit status after each API turn.
6. `result` — ALWAYS LAST. Has total_cost_usd (authoritative), aggregated usage, duration_ms, session_id.

## CC Session Storage

Sessions stored at: ~/.claude/projects/{encoded-path}/{session-id}.jsonl
Path encoding: / → -. Example: /Users/venky/metrom → -Users-venky-metrom
JSONL is append-only linked list (parentUuid → uuid). Types: user, assistant, queue-operation, file-history-snapshot, last-prompt.
Global history: ~/.claude/history.jsonl
C4's database: ~/.config/c4code/sessions.db (SQLite, augments CC data, never writes to CC files).

## Concurrent CC Processes

Safe. No auth conflicts. Each gets own session_id. Only shared constraint is rate limit bucket.

## Resume

`--resume <session-id>` works with stream-json. Loads transcript from disk, continues conversation.
`--resume <id> --fork-session` creates new session ID with prior context.

## Required Flags

`--verbose` is REQUIRED with `--output-format stream-json` (errors without it).

## Shippable Increments

1. Conversation Shell (Electron + CC process + parser + conversation UI)
2. Session Sidebar (list, switching, resume, SQLite)
3. Artifact Pane (code view, diff view, markdown)
4. Vibe Coding + Context Gauge (pins, token bar, permissions)
5. Git Integration (status bar, commit dialog, branches)
6. Automations (saved workflows, built-ins, custom creator)
7. Workspace Context (skills tree, references, CLAUDE.md editor)
8. Intelligence Dashboard (cost charts, token insights, filters)
9. Accessible Mode (guided UI, templates, guardrails)
10. Search + Replay (full-text search, session playback)

## Design Tokens

bg: #0c0c0c, surface: #141414, hover: #1a1a1a, active: #212121
text: #e2e2e2, #a0a0a0, #636363, #3d3d3d
accent: #a78bfa
Tool colors: Read=#6bc5c5, Write=#6ec99a, Edit=#d4a856, Bash=#c9895a, Search=#a78bfa, MCP=#5b9bd5
Fonts: Inter (sans), JetBrains Mono (mono)

## Key Rules

- Never expose ipcRenderer to renderer. Use preload bridge.
- assistant content is an ARRAY — iterate it, don't switch on event type alone.
- Correlate tool results via tool_use_id matching tool_use block id.
- result.total_cost_usd is authoritative — don't estimate from tokens.
- Auto-scroll unless user scrolled up.
- Batch/throttle stream_event updates to prevent lag.