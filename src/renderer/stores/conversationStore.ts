import { create } from 'zustand'
import type { ContentBlock, Message, ProcessState, StreamingBlock } from '../types'

export type PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'zen'

interface ConversationState {
  sessionId: string | null
  model: string | null
  cwd: string | null
  tools: string[]
  messages: Message[]
  isStreaming: boolean
  streamingBlocks: StreamingBlock[]
  processState: ProcessState
  permissionMode: PermissionMode
  totalCost: number
  totalInputTokens: number
  totalOutputTokens: number
  contextUsed: number // latest turn's full input (including cache) — actual context window usage
  contextWindow: number
  // Hook-based permissions: pending requests from the PreToolUse hook server
  pendingPermissions: Array<{ requestId: string; toolName: string; toolInput: Record<string, unknown>; toolUseId: string }>

  handleCCEvent: (event: unknown) => void
  addUserMessage: (text: string) => void
  addSystemMessage: (text: string) => void
  setProcessState: (state: ProcessState) => void
  setPermissionMode: (mode: PermissionMode) => void
  setCwd: (cwd: string) => void
  addPendingPermission: (req: { requestId: string; toolName: string; toolInput: Record<string, unknown>; toolUseId: string }) => void
  removePendingPermission: (requestId: string) => void
  resolvePermission: (requestId: string, decision: 'allow' | 'deny', persist: boolean) => void
  resolveAllPermissions: (decision: 'allow' | 'deny', persist: boolean) => void
  loadConversation: (data: { messages: Message[]; sessionId: string; cwd: string; model: string | null }) => void
  reset: (cwd?: string) => void
}

let msgSeq = 0

// ── Delta batching: accumulate deltas and flush once per frame ──
let pendingDeltas: Array<{ index: number; delta: Record<string, unknown> }> = []
let rafId: number | null = null

function flushPendingDeltas(set: (fn: (s: ConversationState) => Partial<ConversationState>) => void): void {
  if (pendingDeltas.length === 0) return
  const deltas = pendingDeltas
  pendingDeltas = []
  rafId = null

  set(s => {
    const blocks = [...s.streamingBlocks]
    for (const { index, delta } of deltas) {
      const i = blocks.findIndex(b => b.index === index)
      if (i === -1) continue
      const copy = { ...blocks[i] }
      if (delta.type === 'text_delta') copy.content += delta.text as string
      else if (delta.type === 'thinking_delta') copy.content += delta.thinking as string
      else if (delta.type === 'input_json_delta') copy.toolInput = (copy.toolInput || '') + (delta.partial_json as string)
      blocks[i] = copy
    }
    return { streamingBlocks: blocks }
  })
}

function convertStreamingBlocks(sbs: StreamingBlock[]): ContentBlock[] {
  return sbs
    .map((sb): ContentBlock | null => {
      if (sb.type === 'text' && sb.content) return { type: 'text', text: sb.content }
      if (sb.type === 'thinking' && sb.content) return { type: 'thinking', thinking: sb.content }
      if (sb.type === 'tool_use') {
        let input: Record<string, unknown> = {}
        try { input = JSON.parse(sb.toolInput || '{}') } catch { /* noop */ }
        return { type: 'tool_use', id: sb.toolId || '', name: sb.toolName || '', input }
      }
      return null
    })
    .filter((b): b is ContentBlock => b !== null)
}

export const useConversationStore = create<ConversationState>((set, get) => ({
  sessionId: null,
  model: null,
  cwd: null,
  tools: [],
  messages: [],
  isStreaming: false,
  streamingBlocks: [],
  processState: 'idle',
  permissionMode: 'acceptEdits',
  totalCost: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  contextUsed: 0,
  contextWindow: 200000,
  pendingPermissions: [],

  handleCCEvent: (event: unknown) => {
    const ev = event as Record<string, unknown>

    // Debug: log all events to DevTools console
    if (ev.type === 'error' || (ev as Record<string, unknown>).is_error) {
      console.error('[CC Event]', JSON.stringify(ev, null, 2))
    } else if (ev.type === 'result') {
      const r = ev as Record<string, unknown>
      console.log('[CC Event] result', { permission_denials: r.permission_denials, total_cost_usd: r.total_cost_usd })
    } else if (ev.type === 'assistant' || ev.type === 'system') {
      console.log('[CC Event]', ev.type, ev)
    }

    switch (ev.type) {
      case 'system': {
        // Detect context window from model name
        const modelStr = (ev.model as string) || ''
        const ctxWindow = modelStr.includes('[1m]') || modelStr.includes('opus') ? 1000000 : 200000
        set({
          sessionId: ev.session_id as string,
          model: modelStr,
          cwd: ev.cwd as string,
          tools: (ev.tools as string[]) || [],
          isStreaming: true,
          streamingBlocks: [],
          contextWindow: ctxWindow,
        })
        break
      }

      case 'stream_event': {
        const se = ev.event as Record<string, unknown> | undefined
        if (!se) break

        switch (se.type) {
          case 'message_start': {
            // Extract per-turn usage from message_start (accurate context gauge)
            const startMsg = se.message as Record<string, unknown> | undefined
            const startUsage = startMsg?.usage as Record<string, number> | undefined
            let contextUpdate: Partial<ConversationState> = {}
            if (startUsage) {
              const turnCtx = (startUsage.input_tokens || 0)
                + (startUsage.cache_read_input_tokens || 0)
                + (startUsage.cache_creation_input_tokens || 0)
              if (turnCtx > 0) contextUpdate = { contextUsed: turnCtx }
            }

            // New assistant message starting — commit any prior streaming blocks
            set(s => {
              if (s.streamingBlocks.length === 0) return { ...s, ...contextUpdate }
              const blocks = convertStreamingBlocks(s.streamingBlocks)
              if (blocks.length === 0) return { streamingBlocks: [], ...contextUpdate }
              return {
                messages: [...s.messages, { id: `msg-${++msgSeq}`, role: 'assistant' as const, blocks }],
                streamingBlocks: [],
                ...contextUpdate,
              }
            })
            break
          }

          case 'content_block_start': {
            const cb = se.content_block as Record<string, unknown>
            const newBlock: StreamingBlock = {
              index: se.index as number,
              type: cb.type as StreamingBlock['type'],
              content: (cb.text as string) || (cb.thinking as string) || '',
              toolName: cb.name as string | undefined,
              toolId: cb.id as string | undefined,
              toolInput: '',
            }
            set(s => ({ streamingBlocks: [...s.streamingBlocks, newBlock], isStreaming: true }))
            break
          }

          case 'content_block_delta': {
            const delta = se.delta as Record<string, unknown>
            const idx = se.index as number
            pendingDeltas.push({ index: idx, delta })
            if (rafId === null) {
              rafId = requestAnimationFrame(() => flushPendingDeltas(set))
            }
            break
          }
        }
        break
      }

      case 'assistant': {
        const msg = ev.message as Record<string, unknown> | undefined
        if (!msg) break
        const stopReason = msg.stop_reason as string | null
        if (!stopReason) break

        const rawContent = msg.content as Array<Record<string, unknown>>
        const blocks: ContentBlock[] = rawContent
          .map((b): ContentBlock | null => {
            if (b.type === 'text') return { type: 'text', text: b.text as string }
            if (b.type === 'thinking') return { type: 'thinking', thinking: b.thinking as string }
            if (b.type === 'tool_use') return {
              type: 'tool_use',
              id: b.id as string,
              name: b.name as string,
              input: b.input as Record<string, unknown>,
            }
            return null
          })
          .filter((b): b is ContentBlock => b !== null)

        const usage = msg.usage as Record<string, number> | undefined

        const message: Message = {
          id: (msg.id as string) || `msg-${++msgSeq}`,
          role: 'assistant',
          blocks,
          usage: usage ? {
            input_tokens: usage.input_tokens || 0,
            output_tokens: usage.output_tokens || 0,
          } : undefined,
        }

        // Include cache tokens in input total for accurate context gauge
        const cacheRead = ((usage as Record<string, number> | undefined)?.cache_read_input_tokens) || 0
        const cacheCreation = ((usage as Record<string, number> | undefined)?.cache_creation_input_tokens) || 0
        const turnInput = (message.usage?.input_tokens || 0) + cacheRead + cacheCreation

        set(s => ({
          messages: [...s.messages, message],
          streamingBlocks: [],
          isStreaming: stopReason === 'tool_use',
          totalInputTokens: s.totalInputTokens + turnInput,
          totalOutputTokens: s.totalOutputTokens + (message.usage?.output_tokens || 0),
          // Context gauge: latest turn's input is the actual context usage (includes all prior messages)
          contextUsed: turnInput,
        }))
        break
      }

      case 'user': {
        // Tool results — just correlate with tool_use blocks. Permission decisions
        // are handled by the PreToolUse hook server, not by parsing results.
        const userMsg = ev.message as Record<string, unknown> | undefined
        if (!userMsg) break
        const content = userMsg.content as Array<Record<string, unknown>> | undefined
        if (!Array.isArray(content)) break

        for (const block of content) {
          if (block.type !== 'tool_result') continue
          const toolUseId = block.tool_use_id as string
          const resultContent = typeof block.content === 'string'
            ? block.content
            : JSON.stringify(block.content)
          const isError = (block.is_error as boolean) || false

          set(s => {
            const messages = s.messages.map(m => {
              if (m.role !== 'assistant') return m
              const hasMatch = m.blocks.some(b => b.type === 'tool_use' && b.id === toolUseId)
              if (!hasMatch) return m
              return {
                ...m,
                blocks: m.blocks.map(b =>
                  b.type === 'tool_use' && b.id === toolUseId
                    ? { ...b, result: { content: resultContent, is_error: isError } }
                    : b
                ),
              }
            })
            return { messages }
          })
        }
        break
      }

      case 'result': {
        set(s => {
          let messages = s.messages

          // Surface error from result event into conversation
          if (ev.is_error && ev.error) {
            messages = [...messages, {
              id: `err-${++msgSeq}`,
              role: 'assistant' as const,
              blocks: [{ type: 'text' as const, text: `**Error:** ${ev.error as string}` }],
            }]
          }

          // Safety net: commit any uncommitted streaming blocks
          if (s.streamingBlocks.length > 0) {
            const blocks = convertStreamingBlocks(s.streamingBlocks)
            if (blocks.length > 0) {
              messages = [...messages, { id: `msg-${++msgSeq}`, role: 'assistant' as const, blocks }]
            }
          }

          // Try to extract context window from result's usage data
          let contextWindow = s.contextWindow
          const usage = ev.usage as Record<string, unknown> | undefined
          if (usage) {
            const input = ((usage.input_tokens as number) || 0)
              + ((usage.cache_read_input_tokens as number) || 0)
              + ((usage.cache_creation_input_tokens as number) || 0)
            const output = (usage.output_tokens as number) || 0
            return {
              messages,
              totalCost: (ev.total_cost_usd as number) || s.totalCost,
              totalInputTokens: input || s.totalInputTokens,
              totalOutputTokens: output || s.totalOutputTokens,
              contextUsed: s.contextUsed, // per-turn value set by message_start or assistant
              contextWindow,
              isStreaming: false,
              streamingBlocks: [],
            }
          }

          return {
            messages,
            totalCost: (ev.total_cost_usd as number) || s.totalCost,
            contextWindow,
            isStreaming: false,
            streamingBlocks: [],
          }
        })
        break
      }

      case 'error': {
        set(s => {
          let messages = s.messages
          // Commit any in-flight streaming blocks before clearing
          if (s.streamingBlocks.length > 0) {
            const blocks = convertStreamingBlocks(s.streamingBlocks)
            if (blocks.length > 0) {
              messages = [...messages, { id: `msg-${++msgSeq}`, role: 'assistant' as const, blocks }]
            }
          }
          // Add error message if provided
          const errMsg = (ev as Record<string, unknown>).error as string | undefined
          if (errMsg) {
            messages = [...messages, {
              id: `err-${++msgSeq}`,
              role: 'assistant' as const,
              blocks: [{ type: 'text' as const, text: `**Error:** ${errMsg}` }],
            }]
          }
          return { messages, isStreaming: false, streamingBlocks: [] }
        })
        break
      }
    }
  },

  addUserMessage: (text: string) => {
    const message: Message = {
      id: `user-${++msgSeq}`,
      role: 'user',
      blocks: [{ type: 'text', text }],
    }
    set(s => ({ messages: [...s.messages, message] }))
  },

  addSystemMessage: (text: string) => {
    const message: Message = {
      id: `sys-${++msgSeq}`,
      role: 'assistant',
      blocks: [{ type: 'text', text }],
    }
    set(s => ({ messages: [...s.messages, message] }))
  },

  setProcessState: (state: ProcessState) => set({ processState: state }),

  setPermissionMode: (mode: PermissionMode) => {
    set({ permissionMode: mode })
    // Sync to main process so the hook server uses the new mode immediately
    window.c4.setPermissionMode(mode)
  },

  // Hook-based permission actions
  addPendingPermission: (req) => set(s => ({
    pendingPermissions: [...s.pendingPermissions, req],
  })),

  removePendingPermission: (requestId: string) => set(s => ({
    pendingPermissions: s.pendingPermissions.filter(p => p.requestId !== requestId),
  })),

  resolvePermission: (requestId: string, decision: 'allow' | 'deny', persist: boolean) => {
    const state = get()
    const perm = state.pendingPermissions.find(p => p.requestId === requestId)
    if (!perm) return

    const toolInputs = persist && decision === 'allow'
      ? { [perm.toolName]: perm.toolInput }
      : undefined

    set(s => ({
      pendingPermissions: s.pendingPermissions.filter(p => p.requestId !== requestId),
    }))
    window.c4.resolvePermission(requestId, decision, persist, toolInputs)
  },

  resolveAllPermissions: (decision: 'allow' | 'deny', persist: boolean) => {
    const state = get()
    if (state.pendingPermissions.length === 0) return

    // Build tool inputs for "Always Allow" persistence
    const toolInputs: Record<string, Record<string, unknown>> = {}
    if (persist && decision === 'allow') {
      for (const perm of state.pendingPermissions) {
        if (!toolInputs[perm.toolName]) toolInputs[perm.toolName] = perm.toolInput
      }
    }

    // Resolve each pending request
    for (const perm of state.pendingPermissions) {
      window.c4.resolvePermission(perm.requestId, decision, persist,
        persist && decision === 'allow' ? { [perm.toolName]: perm.toolInput } : undefined)
    }
    set({ pendingPermissions: [] })
  },

  setCwd: (cwd: string) => set({ cwd }),

  loadConversation: (data) => {
    // Sum up tokens from loaded messages
    let inputTokens = 0
    let outputTokens = 0
    for (const m of data.messages) {
      if (m.usage) {
        inputTokens += m.usage.input_tokens
        outputTokens += m.usage.output_tokens
      }
    }
    const ctxWindow = data.model?.includes('[1m]') || data.model?.includes('opus') ? 1000000 : 200000
    set({
      messages: data.messages,
      sessionId: data.sessionId,
      cwd: data.cwd,
      model: data.model,
      tools: [],
      isStreaming: false,
      streamingBlocks: [],
      processState: 'idle',
      totalCost: 0,
      totalInputTokens: inputTokens,
      totalOutputTokens: outputTokens,
      contextUsed: inputTokens, // best estimate for loaded sessions
      contextWindow: ctxWindow,
      pendingPermissions: [],
    })
  },

  reset: (cwd?: string) => set({
    sessionId: null,
    model: null,
    cwd: cwd || null,
    tools: [],
    messages: [],
    isStreaming: false,
    streamingBlocks: [],
    processState: 'idle',
    permissionMode: 'acceptEdits',
    totalCost: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    contextUsed: 0,
    contextWindow: 200000,
    pendingPermissions: [],
  }),
}))
