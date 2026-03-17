# Claude Code: stream-json Output & Session Storage Spike

> Tested with Claude Code v2.1.76, claude-opus-4-6[1m], 2026-03-16

---

## 1. stream-json Output Format

### Requirements

```bash
claude -p --output-format stream-json --verbose "your prompt"
```

- `--verbose` is **required** with `--output-format stream-json` (errors without it)
- Add `--include-partial-messages` for token-by-token streaming deltas

### Event Types (NDJSON — one JSON object per line)

#### 1.1 `system` (init)

First event. Emitted once at session start.

```jsonc
{
  "type": "system",
  "subtype": "init",
  "cwd": "/Users/venky/Claude/C4",
  "session_id": "3f1ef649-96a8-4ae6-b50b-6bc24b96be89",
  "tools": ["Bash", "Read", "Edit", "Write", "Grep", "Glob", ...],
  "mcp_servers": [{"name": "claude.ai Gmail", "status": "needs-auth"}, ...],
  "model": "claude-opus-4-6[1m]",
  "permissionMode": "default",
  "slash_commands": ["debug", "simplify", "review", ...],
  "apiKeySource": "none",
  "claude_code_version": "2.1.76",
  "output_style": "default",
  "agents": ["general-purpose", "Explore", "Plan", ...],
  "skills": ["debug", "simplify", "batch", "loop", "claude-api"],
  "plugins": [],
  "uuid": "<unique-event-uuid>",
  "fast_mode_state": "off"
}
```

#### 1.2 `assistant` (model response)

Emitted per content block from the model. Multiple `assistant` events per API turn are common (thinking block, then tool_use, then text).

```jsonc
{
  "type": "assistant",
  "message": {
    "model": "claude-opus-4-6",
    "id": "msg_01Hy1qNPuqvmG1qMQpKrSNyw",
    "type": "message",
    "role": "assistant",
    "content": [
      // One of: {"type": "text", "text": "..."}
      //         {"type": "thinking", "thinking": "...", "signature": "..."}
      //         {"type": "tool_use", "id": "toolu_...", "name": "Read", "input": {...}, "caller": {"type": "direct"}}
    ],
    "stop_reason": null | "end_turn" | "tool_use",
    "stop_sequence": null,
    "usage": {
      "input_tokens": 2,
      "cache_creation_input_tokens": 8712,
      "cache_read_input_tokens": 6527,
      "output_tokens": 6,
      "cache_creation": {
        "ephemeral_5m_input_tokens": 0,
        "ephemeral_1h_input_tokens": 8712
      },
      "service_tier": "standard",
      "inference_geo": "not_available"
    },
    "context_management": null
  },
  "parent_tool_use_id": null,
  "session_id": "3f1ef649-...",
  "uuid": "<event-uuid>"
}
```

**Key notes:**
- `stop_reason` is `null` on intermediate chunks, `"end_turn"` on final, `"tool_use"` when invoking a tool
- Thinking blocks include an opaque `signature` field
- `parent_tool_use_id` is set when this response is from an agent/subagent tool call
- Multiple `assistant` events accumulate — the content array grows across events for the same `msg_` ID

#### 1.3 `user` (tool result)

Emitted when a tool call returns (including permission denials).

```jsonc
{
  "type": "user",
  "message": {
    "role": "user",
    "content": [{
      "type": "tool_result",
      "content": "tool output or error message",
      "is_error": true | false,
      "tool_use_id": "toolu_01Ks14ApyuwDi1S3sfo9KZHw"
    }]
  },
  "parent_tool_use_id": null,
  "session_id": "...",
  "uuid": "...",
  "tool_use_result": "Error: Claude requested permissions to read from ..."
}
```

#### 1.4 `rate_limit_event`

Emitted after each API turn completes.

```jsonc
{
  "type": "rate_limit_event",
  "rate_limit_info": {
    "status": "allowed",
    "resetsAt": 1773709200,         // Unix epoch seconds
    "rateLimitType": "five_hour",
    "overageStatus": "rejected",
    "overageDisabledReason": "org_level_disabled",
    "isUsingOverage": false
  },
  "uuid": "...",
  "session_id": "..."
}
```

#### 1.5 `result` (final)

Last event. Always emitted (success or error).

```jsonc
{
  "type": "result",
  "subtype": "success" | "error",
  "is_error": false,
  "duration_ms": 2934,
  "duration_api_ms": 2920,
  "num_turns": 1,
  "result": "Hello world!",           // Final text output
  "stop_reason": "end_turn",
  "session_id": "3f1ef649-...",
  "total_cost_usd": 0.0578735,
  "usage": {                           // Aggregated across all turns
    "input_tokens": 2,
    "cache_creation_input_tokens": 8712,
    "cache_read_input_tokens": 6527,
    "output_tokens": 6,
    "server_tool_use": { "web_search_requests": 0, "web_fetch_requests": 0 }
  },
  "modelUsage": {
    "claude-opus-4-6[1m]": {
      "inputTokens": 2,
      "outputTokens": 6,
      "cacheReadInputTokens": 6527,
      "cacheCreationInputTokens": 8712,
      "webSearchRequests": 0,
      "costUSD": 0.0578735,
      "contextWindow": 1000000,
      "maxOutputTokens": 32000
    }
  },
  "permission_denials": [],            // Array of {tool_name, tool_use_id, tool_input}
  "fast_mode_state": "off",
  "uuid": "..."
}
```

#### 1.6 `stream_event` (partial messages only)

Only emitted with `--include-partial-messages`. Mirrors the Anthropic Messages API SSE protocol.

```jsonc
// message_start — opening frame
{"type": "stream_event", "event": {"type": "message_start", "message": {...}}, "session_id": "...", "parent_tool_use_id": null, "uuid": "..."}

// content_block_start — new content block
{"type": "stream_event", "event": {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}, ...}

// content_block_delta — token-level delta
{"type": "stream_event", "event": {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "OK"}}, ...}

// content_block_stop — block finished
{"type": "stream_event", "event": {"type": "content_block_stop", "index": 0}, ...}

// message_delta — final usage & stop_reason
{"type": "stream_event", "event": {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {...}, "context_management": {"applied_edits": []}}, ...}

// message_stop — message complete
{"type": "stream_event", "event": {"type": "message_stop"}, ...}
```

**Event ordering (typical):**
1. `system` (init)
2. `stream_event` (message_start) — only with `--include-partial-messages`
3. `stream_event` (content_block_start/delta/stop) — only with `--include-partial-messages`
4. `assistant` (accumulated message)
5. `stream_event` (message_delta, message_stop) — only with `--include-partial-messages`
6. `rate_limit_event`
7. `result` (final)

For multi-turn (tool use), steps 2-6 repeat per turn, with `user` events between turns.

---

## 2. Session Storage (`~/.claude/`)

### Directory Layout

```
~/.claude/
├── settings.json                  # User-level settings (permissions, statusLine)
├── history.jsonl                  # Global prompt history (all projects)
├── sessions/                      # PID-to-session index
│   └── {pid}.json                 # {"pid", "sessionId", "cwd", "startedAt"}
├── projects/                      # Session transcripts, keyed by project path
│   └── -Users-venky-Claude-C4/   # Path with / → -
│       ├── {session-id}.jsonl     # Full conversation transcript (NDJSON)
│       └── memory/                # Persistent memory files
├── session-env/                   # Per-session env snapshots (UUID dirs, often empty)
├── file-history/                  # File backup snapshots per session
│   └── {session-id}/
│       └── {hash}@v1             # File content at point-in-time
├── plans/                         # Plan documents (markdown, adjective-verb-noun names)
├── shell-snapshots/               # Zsh/bash env snapshots for reproducibility
├── backups/                       # Timestamped .claude.json backups
├── debug/                         # Debug logs
├── ide/                           # IDE integration state
├── todos/                         # Todo/task storage
├── cache/                         # General cache
├── plugins/                       # Plugin storage
├── telemetry/                     # Usage telemetry
├── usage-data/                    # Usage tracking
├── paste-cache/                   # Clipboard paste cache
├── readout-cost-cache.json        # Per-day token usage aggregates
├── readout-pricing.json           # Model pricing table
├── readout-tool-cache.json        # Tool definition cache
├── mcp-needs-auth-cache.json      # MCP auth state
├── stats-cache.json               # Statistics cache
└── statsig/                       # Feature flag state
```

### Session Transcript Schema (`projects/{project}/{session-id}.jsonl`)

Each line is a JSON object. The transcript is an append-only log of the full conversation.

**Line types:**

```jsonc
// Queue operations (print mode bookkeeping)
{"type": "queue-operation", "operation": "enqueue"|"dequeue", "timestamp": "ISO-8601", "sessionId": "...", "content": "prompt text"}

// User message
{
  "type": "user",
  "parentUuid": null | "<parent-msg-uuid>",  // Linked list — points to previous message
  "isSidechain": false,
  "promptId": "<uuid>",
  "message": {"role": "user", "content": "..."},
  "uuid": "<msg-uuid>",
  "timestamp": "ISO-8601",
  "permissionMode": "default",
  "userType": "external",
  "cwd": "/Users/venky/Claude/C4",
  "sessionId": "...",
  "version": "2.1.76",
  "gitBranch": "HEAD"
}

// Assistant message
{
  "type": "assistant",
  "parentUuid": "<user-msg-uuid>",
  "isSidechain": false,
  "message": {
    "model": "claude-opus-4-6",
    "id": "msg_...",
    "role": "assistant",
    "content": [/* text, thinking, tool_use blocks */],
    "stop_reason": "end_turn" | "tool_use",
    "usage": {/* token counts */}
  },
  "requestId": "req_...",
  "uuid": "<msg-uuid>",
  "timestamp": "ISO-8601",
  "userType": "external",
  "cwd": "...",
  "sessionId": "...",
  "version": "2.1.76",
  "gitBranch": "HEAD"
}

// File history snapshot (recorded before edits)
{"type": "file-history-snapshot", "messageId": "...", "snapshot": {"messageId": "...", "trackedFileBackups": {}, "timestamp": "ISO-8601"}, "isSnapshotUpdate": false}

// Last prompt marker (end of turn)
{"type": "last-prompt", "lastPrompt": "...", "sessionId": "..."}
```

**Key design points:**
- Messages form a **linked list** via `parentUuid` → `uuid`
- `isSidechain: true` marks branched/alternative responses
- The transcript is **append-only** — no deletions, only additions
- Tool results appear as `user` type messages with `tool_result` content

### Session Index (`sessions/{pid}.json`)

Maps OS process ID to session metadata:

```jsonc
{"pid": 17347, "sessionId": "6e87f508-...", "cwd": "/Users/venky/Projects/Disko", "startedAt": 1773508125248}
```

### History (`history.jsonl`)

Global prompt history across all projects:

```jsonc
{"display": "the prompt text", "pastedContents": {}, "timestamp": 1767713334695, "project": "/Users/venky/...", "sessionId": "..."}
```

---

## 3. Concurrent `claude -p` Processes

**Result: Works perfectly. No auth conflicts.**

Tested by running two simultaneous `claude -p` processes:

```bash
(echo 'respond with just ALPHA' | claude -p --output-format stream-json --verbose) &
(echo 'respond with just BETA'  | claude -p --output-format stream-json --verbose) &
wait
```

Observations:
- Each process gets its own `session_id` (UUIDs are independent)
- Each writes its own JSONL transcript file to the project directory
- No file locking conflicts — files are per-session, not shared
- Auth is not a bottleneck (both authenticated simultaneously)
- Rate limits are shared (both show the same `resetsAt` timestamp) but neither was rejected
- Both returned correct results concurrently

**Implication:** You can safely fan out many `claude -p` processes for parallel workloads. The only shared constraint is the rate limit bucket.

---

## 4. `--resume` Behavior

### What it reads from disk

`--resume <session-id>` loads the JSONL transcript at:
```
~/.claude/projects/{encoded-project-path}/{session-id}.jsonl
```

It reconstructs the full conversation history from the linked-list of messages, then appends the new prompt as the next turn.

### Test result

```bash
# Original session
echo 'respond with just the word ALPHA' | claude -p --output-format stream-json --verbose
# session_id: 1b01e184-990f-480c-aa72-011cf00e5a86

# Resume — model recalls the conversation
echo 'what word did I ask you to say?' | claude -p --output-format stream-json --verbose \
  --resume 1b01e184-990f-480c-aa72-011cf00e5a86
# Output: "ALPHA" ✅ — correctly recalled prior context
```

**stream-json works with --resume:** The init event reports the same `session_id`, and all events flow normally.

### `--fork-session`

When combined with `--resume`, `--fork-session` creates a **new session ID** but loads the prior conversation as context:

```bash
echo 'what word?' | claude -p --resume <original-id> --fork-session ...
# init event shows: "session_id": "8c69a57c-..." (new UUID, not the original)
```

This creates a branched conversation without mutating the original transcript.

### `--no-session-persistence`

Prevents writing the JSONL transcript to disk. Verified: no file was created for the session. The session still gets a `session_id` in the stream output, but nothing is persisted. Cannot be resumed.

---

## 5. Useful Flag Combinations

| Flags | Behavior |
|-------|----------|
| `-p --output-format stream-json --verbose` | Base NDJSON streaming (required combo) |
| `+ --include-partial-messages` | Adds `stream_event` deltas (token-by-token) |
| `+ --resume <id>` | Continues prior conversation, full stream output |
| `+ --resume <id> --fork-session` | Branches conversation with new session ID |
| `+ --no-session-persistence` | Ephemeral — no disk writes, can't resume |
| `+ --session-id <uuid>` | Force a specific session UUID |
| `+ --max-budget-usd <n>` | Cap spending per invocation |
| `+ --fallback-model <model>` | Auto-fallback on overload |
| `+ --dangerously-skip-permissions` | No permission prompts (sandbox only) |
| `+ --allowedTools "Read Edit"` | Restrict available tools |

---

## 6. Summary for Building Integrations

1. **Parse NDJSON line-by-line.** Each line is independent valid JSON.
2. **Use `type` field to route.** The 6 event types are: `system`, `assistant`, `user`, `rate_limit_event`, `stream_event`, `result`.
3. **`result` is always last** and contains aggregated cost/usage — use it for billing/logging.
4. **`session_id` from init** is your handle for `--resume` later.
5. **Concurrent processes are safe.** No shared state conflicts.
6. **Transcripts are project-scoped.** The project path is mangled (`/` → `-`) into the directory name under `~/.claude/projects/`.
7. **`--include-partial-messages`** adds granular streaming but significantly increases event volume — only use if you need real-time display.
