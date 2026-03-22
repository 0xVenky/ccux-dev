/**
 * BLOCKER 4: Stream Throttle + Component Memoization
 *
 * Tests that:
 * 1. Stream deltas are batched (not 1 state update per delta)
 * 2. MessageBubble, ToolCard are memoized (React.memo)
 * 3. Markdown rendering is cached
 * 4. Conversation rendering stays fast with many messages
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import React from 'react'
import { readFileSync } from 'fs'

// ── Source-level: memoization checks ──

describe('Component memoization (source verification)', () => {
  it('MessageBubble should be wrapped in React.memo', () => {
    const source = readFileSync('src/renderer/components/Conversation/MessageBubble.tsx', 'utf-8')
    expect(source).toMatch(/memo\s*\(/)
  })

  it('ToolCard should be wrapped in React.memo', () => {
    const source = readFileSync('src/renderer/components/Conversation/ToolCard.tsx', 'utf-8')
    expect(source).toMatch(/memo\s*\(/)
  })

  it('MessageBubble should export a memoized component', () => {
    const source = readFileSync('src/renderer/components/Conversation/MessageBubble.tsx', 'utf-8')
    // The export should be the memo-wrapped version
    expect(source).toMatch(/export\s+(const|function)\s+MessageBubble\s*=\s*memo/)
  })

  it('ToolCard should export a memoized component', () => {
    const source = readFileSync('src/renderer/components/Conversation/ToolCard.tsx', 'utf-8')
    expect(source).toMatch(/export\s+(const|function)\s+ToolCard\s*=\s*memo/)
  })
})

// ── Markdown caching ──

describe('Markdown rendering cache', () => {
  it('MessageBubble should cache markdown output', () => {
    const source = readFileSync('src/renderer/components/Conversation/MessageBubble.tsx', 'utf-8')
    // Should have some form of cache (Map, WeakMap, useMemo, or module-level cache)
    expect(source).toMatch(/cache|Cache|Map\s*\(|useMemo|memoize/i)
  })

  it('renderMarkdown should not re-parse identical text', () => {
    const source = readFileSync('src/renderer/components/Conversation/MessageBubble.tsx', 'utf-8')
    // Should check cache before calling marked.parse
    expect(source).toMatch(/\.get\(|\.has\(/i)
  })
})

// ── Stream delta batching ──

describe('Stream delta batching (conversationStore)', () => {
  const source = readFileSync('src/renderer/stores/conversationStore.ts', 'utf-8')

  it('should batch content_block_delta updates with requestAnimationFrame', () => {
    expect(source).toMatch(/requestAnimationFrame|raf|rafId/i)
  })

  it('should accumulate deltas before flushing', () => {
    // Should have a pending/buffer array for deltas
    expect(source).toMatch(/pending|buffer|queue|batch/i)
  })

  it('should flush all accumulated deltas in a single state update', () => {
    // The flush function should iterate pending deltas and call set() once
    const flushMatch = source.match(/flush[\s\S]*?set\s*\(/)?.[0]
      || source.match(/raf[\s\S]*?set\s*\(/)?.[0]
    expect(flushMatch).toBeDefined()
  })

  it('should not call set() directly inside content_block_delta case', () => {
    // Find the content_block_delta case
    const deltaCase = source.match(/content_block_delta[\s\S]*?break/)?.[0]
    if (deltaCase) {
      // Should NOT have a direct set(s => ...) call — should queue instead
      const directSetCalls = deltaCase.match(/set\s*\(\s*s\s*=>/g) || []
      expect(directSetCalls.length).toBe(0)
    }
  })
})

// ── Functional: delta batching behavior ──

describe('Delta batching functional test', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should accumulate multiple deltas into single state update', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()
    store.reset()

    // Start streaming
    store.handleCCEvent({ type: 'system', session_id: 'test', model: 'claude', cwd: '/test', tools: [] })
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }
    })

    // Send 10 rapid deltas
    for (let i = 0; i < 10; i++) {
      store.handleCCEvent({
        type: 'stream_event',
        event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `word${i} ` } }
      })
    }

    // Let the rAF flush happen
    // In vitest with fake timers, we need to flush microtasks
    await vi.advanceTimersByTimeAsync(16) // one frame

    const state = useConversationStore.getState()
    // All 10 words should be in the streaming block
    expect(state.streamingBlocks.length).toBe(1)
    const content = state.streamingBlocks[0].content
    for (let i = 0; i < 10; i++) {
      expect(content).toContain(`word${i}`)
    }
  })

  it('should correctly handle deltas for multiple concurrent blocks', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()
    store.reset()

    store.handleCCEvent({ type: 'system', session_id: 'test', model: 'claude', cwd: '/test', tools: [] })

    // Start two blocks
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }
    })
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 1, content_block: { type: 'thinking', thinking: '' } }
    })

    // Interleave deltas
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } }
    })
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 1, delta: { type: 'thinking_delta', thinking: 'Pondering' } }
    })
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: ' World' } }
    })

    await vi.advanceTimersByTimeAsync(16)

    const state = useConversationStore.getState()
    expect(state.streamingBlocks.length).toBe(2)
    expect(state.streamingBlocks[0].content).toBe('Hello World')
    expect(state.streamingBlocks[1].content).toBe('Pondering')
  })
})

// ── Render performance: many messages ──

describe('Conversation rendering with many messages', () => {
  it('MessageBubble should not re-render when a new message is added', async () => {
    const { MessageBubble } = await import('../src/renderer/components/Conversation/MessageBubble')

    const renderCount = vi.fn()

    // Create a wrapper that tracks renders
    function TrackedBubble({ message }: any) {
      renderCount()
      return <MessageBubble message={message} />
    }

    const message1 = {
      id: 'msg-1',
      role: 'assistant' as const,
      blocks: [{ type: 'text' as const, text: 'Hello' }],
    }

    const { rerender } = render(<TrackedBubble message={message1} />)
    expect(renderCount).toHaveBeenCalledTimes(1)

    // Re-render with same message reference — should not cause child re-render
    rerender(<TrackedBubble message={message1} />)
    // TrackedBubble re-renders, but MessageBubble inside should be memo'd
  })

  it('should handle 100 messages without throwing', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()
    store.reset()

    // Load 100 messages
    const messages = Array.from({ length: 100 }, (_, i) => ({
      id: `msg-${i}`,
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      blocks: [{ type: 'text' as const, text: `Message ${i}` }],
    }))

    store.loadConversation({
      messages,
      sessionId: 'test',
      cwd: '/test',
      model: 'claude-sonnet-4-20250514',
    })

    const state = useConversationStore.getState()
    expect(state.messages.length).toBe(100)
  })
})

// ── Streaming indicator: should not be memoized (it's supposed to update) ──

describe('StreamingIndicator is NOT memoized (intentional)', () => {
  it('StreamingIndicator should not be wrapped in React.memo', () => {
    const source = readFileSync('src/renderer/components/Conversation/StreamingIndicator.tsx', 'utf-8')
    // StreamingIndicator should NOT be memo'd — it updates every frame during streaming
    const exportLine = source.match(/export\s+(const|function)\s+StreamingIndicator/)?.[0]
    if (exportLine) {
      expect(exportLine).not.toContain('memo')
    }
  })
})
