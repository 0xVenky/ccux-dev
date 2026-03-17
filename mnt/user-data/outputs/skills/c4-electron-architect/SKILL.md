---
name: c4-electron-architect
description: "Architecture and patterns for the C4.code Electron application. Use whenever building, modifying, or debugging the Electron main process, IPC communication, window management, or CC subprocess handling. Triggers on: Electron setup, IPC handlers, main process, preload bridge, window creation, CC process spawning, stream-json parsing, subprocess management, NDJSON parsing."
---

# C4.code Electron Architecture Skill

## App Structure

C4.code is an Electron app using electron-vite for build tooling. Three process contexts:

1. **Main process** (Node.js) — CC subprocess management, SQLite, git, file system, IPC handlers
2. **Preload** (isolated) — Secure bridge exposing typed IPC to renderer via contextBridge
3. **Renderer** (browser/React) — All UI rendering, state management, user interaction

## CC Process Manager (`src/main/cc-process.ts`)

Core responsibility: spawn and manage `claude -p` subprocesses.

### Spawn Command

```bash
claude -p --output-format stream-json --verbose --include-partial-messages
```

- `--verbose` is REQUIRED with `--output-format stream-json` (errors without it)
- `--include-partial-messages` adds `stream_event` deltas for real-time text streaming
- For resume: add `--resume <session-id>`
- For forking: add `--resume <session-id> --fork-session`

### Process Lifecycle

```typescript
import { spawn, ChildProcess } from 'child_process';
import readline from 'readline';

interface CCProcess {
  sessionId: string | null;   // null until system init event arrives
  process: ChildProcess;
  status: 'starting' | 'running' | 'idle' | 'dead';
  projectPath: string;
  model: string | null;       // null until system init
}

function spawnCC(projectPath: string, resumeId?: string): CCProcess {
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'];
  if (resumeId) {
    args.push('--resume', resumeId);
  }

  const proc = spawn('claude', args, {
    cwd: projectPath,
    env: { ...process.env },  // inherit PATH, auth tokens
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  return { sessionId: null, process: proc, status: 'starting', projectPath, model: null };
}
```

### Key Patterns

- One CC process per active session. Map of `sessionId → CCProcess`.
- Write user prompts to stdin: `process.stdin.write(prompt + '\n')`.
- Read NDJSON from stdout line-by-line using readline.
- `sessionId` is NOT known at spawn time — it arrives in the first `system` init event.
- Handle stderr for error capture (CC logs warnings/errors there).
- Send SIGINT for interrupt (Cmd+.), SIGTERM for graceful shutdown on tab close.
- Kill all CC processes on app quit (`app.on('before-quit')`).

### Additional Useful Flags

| Flag | Purpose |
|------|---------|
| `--max-budget-usd <n>` | Cap spending per invocation |
| `--fallback-model <model>` | Auto-fallback on API overload |
| `--session-id <uuid>` | Force a specific session UUID |
| `--allowedTools "Read Edit"` | Restrict available tools |
| `--dangerously-skip-permissions` | Skip permission prompts (dev only) |
| `--no-session-persistence` | Ephemeral session, no disk writes |

## NDJSON Stream Parser (`src/main/stream-parser.ts`)

Reads stdout line by line. Each line is one JSON object. Route on the `type` field.

### The 6 Event Types

```typescript
type CCEventType = 'system' | 'assistant' | 'user' | 'stream_event' | 'rate_limit_event' | 'result';
```

### Event Flow (typical multi-turn with tool use)

```
1. system          → init (first event, always)
2. stream_event    → message_start
3. stream_event    → content_block_start (thinking)
4. stream_event    → content_block_delta (thinking tokens)
5. stream_event    → content_block_stop
6. stream_event    → content_block_start (tool_use)
7. stream_event    → content_block_delta (tool input tokens)
8. stream_event    → content_block_stop
9. assistant       → accumulated message (thinking + tool_use in content array)
10. stream_event   → message_delta (stop_reason: "tool_use")
11. stream_event   → message_stop
12. user           → tool_result (Read/Edit/Bash output)
13. [repeat 2-12 for each tool turn]
14. assistant      → final message (text response)
15. rate_limit_event
16. result         → always last (total_cost_usd, aggregated usage)
```

### Parser Implementation

```typescript
const rl = readline.createInterface({ input: ccProcess.stdout });

rl.on('line', (line: string) => {
  let event: any;
  try {
    event = JSON.parse(line);
  } catch {
    return; // non-JSON line (CC logging), ignore
  }

  switch (event.type) {
    case 'system':
      // First event. Extract session_id, model, cwd, tools, skills, mcp_servers
      ccHandle.sessionId = event.session_id;
      ccHandle.model = event.model;
      mainWindow.webContents.send('cc-event', { type: 'init', data: event });
      break;

    case 'assistant':
      // message.content is an ARRAY of mixed blocks:
      // {type:"text", text:"..."} — response text
      // {type:"thinking", thinking:"...", signature:"..."} — extended thinking
      // {type:"tool_use", id:"toolu_...", name:"Read", input:{...}} — tool invocation
      // IMPORTANT: one assistant event can contain multiple block types
      mainWindow.webContents.send('cc-event', { type: 'assistant', data: event });
      break;

    case 'user':
      // Tool results. message.content[{type:"tool_result", content, is_error, tool_use_id}]
      // Also surfaces permission denials
      mainWindow.webContents.send('cc-event', { type: 'tool_result', data: event });
      break;

    case 'stream_event':
      // Token-by-token streaming. event.event contains the SSE-style payload:
      // message_start, content_block_start, content_block_delta, content_block_stop,
      // message_delta, message_stop
      // For real-time text: look for content_block_delta with delta.type === 'text_delta'
      mainWindow.webContents.send('cc-event', { type: 'stream', data: event });
      break;

    case 'rate_limit_event':
      // Rate limit status after each API turn
      mainWindow.webContents.send('cc-event', { type: 'rate_limit', data: event });
      break;

    case 'result':
      // ALWAYS the last event. Contains:
      // total_cost_usd — exact cost (not estimated)
      // usage — aggregated token counts across all turns
      // duration_ms — total wall time
      // session_id — for resume
      // modelUsage — per-model breakdown with contextWindow and maxOutputTokens
      ccHandle.status = 'idle';
      mainWindow.webContents.send('cc-event', { type: 'result', data: event });
      break;
  }
});
```

### Critical: Content Array Parsing

The `assistant` event's `message.content` is an array, not a single block. Parse each element:

```typescript
function parseAssistantContent(content: any[]): ParsedBlocks {
  const blocks: ParsedBlock[] = [];
  for (const block of content) {
    switch (block.type) {
      case 'text':
        blocks.push({ kind: 'text', text: block.text });
        break;
      case 'thinking':
        blocks.push({ kind: 'thinking', text: block.thinking });
        break;
      case 'tool_use':
        blocks.push({
          kind: 'tool_use',
          toolId: block.id,       // "toolu_01Ks..." — correlates with tool_result
          name: block.name,       // "Read", "Edit", "Write", "Bash", etc.
          input: block.input,     // tool-specific args (file_path, command, etc.)
        });
        break;
    }
  }
  return blocks;
}
```

### Tool Use → Tool Result Correlation

Tool results arrive as `user` events with `tool_use_id` matching the `tool_use` block's `id`. Use this to update the corresponding tool card in the UI:

```typescript
// When assistant event has tool_use block:
//   block.id = "toolu_01Ks14ApyuwDi1S3sfo9KZHw"
//
// Later, user event arrives:
//   message.content[0].tool_use_id = "toolu_01Ks14ApyuwDi1S3sfo9KZHw"
//   message.content[0].content = "file contents or command output"
//   message.content[0].is_error = true/false
```

## Session Storage on Disk

CC stores session transcripts at:
```
~/.claude/projects/{encoded-path}/{session-id}.jsonl
```

Where `{encoded-path}` replaces `/` with `-`. Example:
```
/Users/venky/metrom → -Users-venky-metrom
```

Each `.jsonl` file is an append-only linked list of messages with `parentUuid` → `uuid` references. Messages have types: `user`, `assistant`, `queue-operation`, `file-history-snapshot`, `last-prompt`.

C4.code reads these for session listing and search. Never writes to CC's files.

## IPC Contract (`src/shared/events.ts`)

Main → Renderer:
- `cc-event` — { type: 'init'|'assistant'|'tool_result'|'stream'|'rate_limit'|'result', data }
- `session-status` — process state changes
- `git-status` — git branch/dirty updates

Renderer → Main (via invoke):
- `send-prompt` — { sessionId, prompt }
- `new-session` — { projectPath, model?, effort?, resumeId? }
- `interrupt-session` — { sessionId }
- `close-session` — { sessionId }
- `read-file` — { filePath } → returns file content
- `list-sessions` — {} → returns session metadata array
- `git-status` — { projectPath } → returns git info
- `git-commit` — { projectPath, message, files }
- `git-switch-branch` — { projectPath, branch }

## Preload Bridge (`src/preload/index.ts`)

```typescript
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('c4', {
  // Commands (renderer → main)
  sendPrompt: (sessionId: string, prompt: string) =>
    ipcRenderer.invoke('send-prompt', { sessionId, prompt }),
  newSession: (opts: { projectPath: string; model?: string; resumeId?: string }) =>
    ipcRenderer.invoke('new-session', opts),
  interruptSession: (sessionId: string) =>
    ipcRenderer.invoke('interrupt-session', { sessionId }),
  readFile: (filePath: string) =>
    ipcRenderer.invoke('read-file', { filePath }),
  listSessions: () =>
    ipcRenderer.invoke('list-sessions'),

  // Events (main → renderer)
  onCCEvent: (cb: (data: any) => void) => {
    ipcRenderer.on('cc-event', (_, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('cc-event');
  },
  onSessionStatus: (cb: (data: any) => void) => {
    ipcRenderer.on('session-status', (_, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('session-status');
  },
});
```

## Critical Rules

- NEVER expose ipcRenderer directly to renderer. Always use preload bridge.
- NEVER run CC processes from the renderer. Always via main process IPC.
- Handle CC process crashes gracefully — emit 'session-status' with status 'dead', show error in UI.
- Set process CWD to the project directory when spawning CC.
- Pass environment variables through to CC process (inherits PATH, auth tokens, API keys).
- The `result` event's `total_cost_usd` is the authoritative cost — use it instead of estimating from token counts.
- `--verbose` is required. Without it, `--output-format stream-json` fails silently.