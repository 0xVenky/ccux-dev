import { create } from 'zustand'
import type { ContentBlock, Message, ProcessState, StreamingBlock } from '../types'

interface ConversationState {
  sessionId: string | null
  model: string | null
  cwd: string | null
  tools: string[]
  messages: Message[]
  isStreaming: boolean
  streamingBlocks: StreamingBlock[]
  processState: ProcessState
  totalCost: number

  handleCCEvent: (event: unknown) => void
  addUserMessage: (text: string) => void
  setProcessState: (state: ProcessState) => void
  loadConversation: (data: { messages: Message[]; sessionId: string; cwd: string; model: string | null }) => void
  reset: () => void
}

let msgSeq = 0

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
  totalCost: 0,

  handleCCEvent: (event: unknown) => {
    const ev = event as Record<string, unknown>

    switch (ev.type) {
      case 'system': {
        set({
          sessionId: ev.session_id as string,
          model: ev.model as string,
          cwd: ev.cwd as string,
          tools: (ev.tools as string[]) || [],
          isStreaming: true,
          streamingBlocks: [],
        })
        break
      }

      case 'stream_event': {
        const se = ev.event as Record<string, unknown> | undefined
        if (!se) break

        switch (se.type) {
          case 'message_start': {
            // New assistant message starting — commit any prior streaming blocks
            set(s => {
              if (s.streamingBlocks.length === 0) return s
              const blocks = convertStreamingBlocks(s.streamingBlocks)
              if (blocks.length === 0) return { streamingBlocks: [] }
              return {
                messages: [...s.messages, { id: `msg-${++msgSeq}`, role: 'assistant' as const, blocks }],
                streamingBlocks: [],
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
            set(s => {
              const blocks = s.streamingBlocks.map(b => {
                if (b.index !== idx) return b
                const copy = { ...b }
                if (delta.type === 'text_delta') copy.content += delta.text as string
                else if (delta.type === 'thinking_delta') copy.content += delta.thinking as string
                else if (delta.type === 'input_json_delta') copy.toolInput = (copy.toolInput || '') + (delta.partial_json as string)
                return copy
              })
              return { streamingBlocks: blocks }
            })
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

        set(s => ({
          messages: [...s.messages, message],
          streamingBlocks: [],
          isStreaming: stopReason === 'tool_use',
        }))
        break
      }

      case 'user': {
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

          set(s => {
            const messages = s.messages.map(m => {
              if (m.role !== 'assistant') return m
              const hasMatch = m.blocks.some(b => b.type === 'tool_use' && b.id === toolUseId)
              if (!hasMatch) return m
              return {
                ...m,
                blocks: m.blocks.map(b =>
                  b.type === 'tool_use' && b.id === toolUseId
                    ? { ...b, result: { content: resultContent, is_error: (block.is_error as boolean) || false } }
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
          // Safety net: commit any uncommitted streaming blocks
          if (s.streamingBlocks.length > 0) {
            const blocks = convertStreamingBlocks(s.streamingBlocks)
            if (blocks.length > 0) {
              messages = [...messages, { id: `msg-${++msgSeq}`, role: 'assistant' as const, blocks }]
            }
          }
          return {
            messages,
            totalCost: (ev.total_cost_usd as number) || s.totalCost,
            isStreaming: false,
            streamingBlocks: [],
          }
        })
        break
      }

      case 'error': {
        set({ isStreaming: false, streamingBlocks: [] })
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

  setProcessState: (state: ProcessState) => set({ processState: state }),

  loadConversation: (data) => set({
    messages: data.messages,
    sessionId: data.sessionId,
    cwd: data.cwd,
    model: data.model,
    tools: [],
    isStreaming: false,
    streamingBlocks: [],
    processState: 'idle',
    totalCost: 0,
  }),

  reset: () => set({
    sessionId: null,
    model: null,
    cwd: null,
    tools: [],
    messages: [],
    isStreaming: false,
    streamingBlocks: [],
    processState: 'idle',
    totalCost: 0,
  }),
}))
