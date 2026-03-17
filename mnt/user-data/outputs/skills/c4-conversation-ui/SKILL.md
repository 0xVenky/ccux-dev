---
name: c4-conversation-ui
description: "Patterns for rendering Claude Code's conversation UI in C4.code. Use whenever building or modifying the conversation pane, message bubbles, tool cards, thinking blocks, artifact cards, permission modals, input area, cost lines, or streaming text. Triggers on: conversation rendering, message components, tool card, thinking block, artifact preview, permission dialog, input area, streaming text, chat UI, content blocks."
---

# C4.code Conversation UI Skill

## Core Concept: Content Block Rendering

CC's `assistant` events contain a `message.content` array with mixed block types. A single assistant turn can contain thinking + tool_use + text blocks. The UI must iterate the content array and render each block type appropriately.

```typescript
// CC assistant message content is an array of these:
type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, any>; caller?: any };
```

## State Architecture (Zustand)

```typescript
interface ConversationState {
  messages: ConversationMessage[];
  activeSessionId: string | null;
  isStreaming: boolean;
  streamingText: string;           // accumulates text_delta tokens during streaming
  streamingThinking: string;       // accumulates thinking_delta tokens during streaming
  currentContentBlockType: string | null; // 'text' | 'thinking' | 'tool_use' during streaming
  pendingToolCalls: Map<string, ToolCall>; // toolId → ToolCall, awaiting results
  sessionMeta: {                   // from system init event
    sessionId: string;
    model: string;
    cwd: string;
    tools: string[];
    skills: string[];
    mcpServers: any[];
  } | null;
  totalCostUsd: number;            // from result event
  lastUsage: UsageData | null;
}

interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  blocks: RenderedBlock[];
  usage?: UsageData;
  timestamp: number;
}

type RenderedBlock =
  | { kind: 'text'; text: string }
  | { kind: 'thinking'; text: string; collapsed: boolean }
  | { kind: 'tool_use'; toolId: string; name: string; target: string; detail?: string; status: 'running' | 'done' | 'error'; result?: string; hasArtifact: boolean }
  | { kind: 'cost'; inputTokens: number; outputTokens: number; cacheRead: number; costUsd: number };

interface ToolCall {
  toolId: string;
  name: string;
  input: Record<string, any>;
  status: 'running' | 'done' | 'error';
  result?: string;
}

interface UsageData {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}
```

## Event Processing Pipeline

### 1. `system` (init) → Set session metadata

```typescript
case 'init':
  setSessionMeta({
    sessionId: event.data.session_id,
    model: event.data.model,
    cwd: event.data.cwd,
    tools: event.data.tools,
    skills: event.data.skills,
    mcpServers: event.data.mcp_servers,
  });
  break;
```

### 2. `stream_event` → Real-time text streaming

```typescript
case 'stream':
  const se = event.data.event;

  if (se.type === 'content_block_start') {
    setCurrentContentBlockType(se.content_block.type);
    if (se.content_block.type === 'text') setStreamingText('');
    if (se.content_block.type === 'thinking') setStreamingThinking('');
    setIsStreaming(true);
  }

  if (se.type === 'content_block_delta') {
    if (se.delta.type === 'text_delta') {
      appendStreamingText(se.delta.text);
    }
    if (se.delta.type === 'thinking_delta') {
      appendStreamingThinking(se.delta.thinking);
    }
    // tool_use deltas: input_json_delta — accumulate for tool card rendering
  }

  if (se.type === 'content_block_stop') {
    setCurrentContentBlockType(null);
  }

  if (se.type === 'message_stop') {
    setIsStreaming(false);
    // Clear streaming buffers — the full assistant event has the complete data
  }
  break;
```

### 3. `assistant` → Complete message with all content blocks

```typescript
case 'assistant':
  const msg = event.data.message;
  const blocks: RenderedBlock[] = [];

  for (const block of msg.content) {
    if (block.type === 'text') {
      blocks.push({ kind: 'text', text: block.text });
    }
    if (block.type === 'thinking') {
      blocks.push({ kind: 'thinking', text: block.thinking, collapsed: true });
    }
    if (block.type === 'tool_use') {
      const target = extractTarget(block.name, block.input);
      blocks.push({
        kind: 'tool_use',
        toolId: block.id,
        name: block.name,
        target,
        status: 'running',
        hasArtifact: ['Write', 'Edit', 'MultiEdit'].includes(block.name),
      });
      // Track pending tool call for result correlation
      addPendingToolCall(block.id, { toolId: block.id, name: block.name, input: block.input, status: 'running' });
    }
  }

  // Add usage as cost block if available
  if (msg.usage) {
    blocks.push({
      kind: 'cost',
      inputTokens: msg.usage.input_tokens,
      outputTokens: msg.usage.output_tokens,
      cacheRead: msg.usage.cache_read_input_tokens || 0,
      costUsd: 0, // Will be set accurately from result event
    });
  }

  addMessage({ id: msg.id, role: 'assistant', blocks, usage: msg.usage, timestamp: Date.now() });
  break;
```

### 4. `user` (tool_result) → Update tool card status

```typescript
case 'tool_result':
  const results = event.data.message.content;
  for (const r of results) {
    if (r.type === 'tool_result') {
      updateToolCall(r.tool_use_id, {
        status: r.is_error ? 'error' : 'done',
        result: typeof r.content === 'string' ? r.content : JSON.stringify(r.content),
      });
    }
  }
  break;
```

### 5. `result` → Session complete, authoritative cost

```typescript
case 'result':
  setTotalCostUsd(event.data.total_cost_usd);
  setIsStreaming(false);
  // Update the last cost block with accurate total
  // event.data.usage has aggregated token counts
  // event.data.duration_ms has wall clock time
  // event.data.session_id is the resume handle
  break;
```

## Helper: Extract Target from Tool Input

```typescript
function extractTarget(toolName: string, input: Record<string, any>): string {
  switch (toolName) {
    case 'Read':
      return input.file_path || input.path || 'unknown file';
    case 'Write':
    case 'Edit':
    case 'MultiEdit':
      return input.file_path || input.path || 'unknown file';
    case 'Bash':
      return input.command || input.cmd || 'command';
    case 'Grep':
      return input.pattern ? `grep: ${input.pattern}` : 'search';
    case 'Glob':
      return input.pattern || 'glob';
    default:
      // MCP tools or unknown — show tool name
      return `${toolName}`;
  }
}

function extractDetail(toolName: string, result?: string): string | undefined {
  if (!result) return undefined;
  if (toolName === 'Read') {
    const lines = result.split('\n').length;
    return `${lines} lines`;
  }
  if (toolName === 'Bash') {
    const lines = result.split('\n');
    return lines.length > 1 ? lines[0].slice(0, 60) : result.slice(0, 60);
  }
  return undefined;
}
```

## Component Hierarchy

```
ConversationPane
├── ChromeBar
│   ├── SessionTitle (editable)
│   ├── ModelBadge (from system init: event.model)
│   ├── ContextGauge (token usage vs 1M window)
│   └── CommitButton
├── MessageList (scrollable, auto-scroll to bottom)
│   ├── SessionStartLine ("cwd · model · session started")
│   ├── UserMessage (right-aligned bubble)
│   │   └── user prompt text + file attachment chips
│   ├── AssistantMessage
│   │   ├── ClaudeAvatar + "Claude" label
│   │   ├── ThinkingBlock (for {kind:'thinking'} blocks)
│   │   ├── TextBlock (for {kind:'text'} blocks, rendered markdown)
│   │   ├── ToolCard (for {kind:'tool_use'} blocks, color-coded)
│   │   └── CostLine (for {kind:'cost'} blocks, dim)
│   ├── StreamingIndicator (when isStreaming, shows partial text + cursor)
│   └── PermissionDenial (when tool_result has is_error from permission denial)
└── InputArea
    ├── Textarea (auto-grow, Cmd+Enter to send)
    ├── AttachButton
    ├── AutomationPicker
    └── SendButton
```

## Tool Card Design

Compact single-line cards. Color-coded left border and icon by tool name.

```
Tool Name        Color           Icon   Clickable (opens artifact)
────────────────────────────────────────────────────────────────
Read             #6bc5c5 cyan    📖     No
Write            #6ec99a green   ✦      Yes
Edit             #d4a856 yellow  ✏️     Yes
MultiEdit        #d4a856 yellow  ✏️     Yes
Bash             #c9895a orange  ▶      Expandable (shows output)
Grep             #a78bfa purple  ◎      No
Glob             #a78bfa purple  ◎      No
Search           #a78bfa purple  ◎      No
MCP tools        #5b9bd5 blue    ⬡      Depends on tool
```

Tool card states:
- **running**: shows spinner/pulse animation, dim detail text
- **done**: shows result summary, clickable if hasArtifact
- **error**: shows red accent, error message truncated

Bash tool cards have an expand/collapse toggle:
- Collapsed: shows command + first line of output
- Expanded: full output in scrollable monospace block (max-height 300px)

## Thinking Block

- Collapsed (default): purple left border, "Thinking" label with first ~60 chars
- Expanded (on click): full thinking text, italic, dimmed (#636363)
- During streaming: show "Thinking..." with animated dots, partial thinking text accumulates

Styling:
```css
background: #a78bfa15;
border-left: 2px solid #7c5cbf;
padding: 8px 12px;
border-radius: 8px;
```

## Streaming Text Display

While `isStreaming` is true and `streamingText` is accumulating:
- Show partial text in the "in progress" assistant message area
- Append a blinking cursor block (▊) after the last character
- Use `requestAnimationFrame` or throttle state updates to 60fps max
- When `message_stop` fires, clear streaming state — the `assistant` event has the complete text

## Input Area

- Rounded container (#141414 bg, #232323 border, #7c5cbf border on focus)
- Textarea: 14px Inter, auto-grows up to 6 lines
- Send on Cmd+Enter (NOT plain Enter — allow multi-line)
- Send button: #a78bfa when has text, #212121 when empty
- On send: call `window.c4.sendPrompt(sessionId, text)` via preload bridge

## Cost Line

After each complete assistant turn (from assistant event's usage field):
```
↑ 4,218  ↓ 34,012  cache: 12,340  $0.47
```

After session completes (from result event):
```
session total: ↑ 15,230  ↓ 89,412  $1.23  (14.2s)
```

Use `result.total_cost_usd` for authoritative cost — don't estimate from tokens.

## Critical Rules

- Auto-scroll to bottom on new messages. Stop auto-scroll if user scrolled up manually. Resume auto-scroll if user scrolls back to bottom.
- Render markdown in text blocks using `marked`. Sanitize HTML.
- Inline code: #6bc5c5 on #212121 background, 4px border-radius.
- Multiple `assistant` events can share the same `message.id` — content accumulates across events. Deduplicate or merge by message ID.
- `stop_reason: "tool_use"` on an assistant event means CC is about to invoke a tool — the next event will be a `user` tool_result.
- `stop_reason: "end_turn"` means CC is done responding.
- Never show raw JSON. Always parse and render structured components.
- Handle rapid stream_event bursts (dozens per second) — batch or throttle UI updates.