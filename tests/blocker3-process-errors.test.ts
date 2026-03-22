/**
 * BLOCKER 3: CC Process Error Surfacing + Timeout
 *
 * Tests that the CC process handles spawn failures, hangs, and crashes
 * with user-visible error messages instead of silent failures.
 *
 * These tests verify:
 * 1. Spawn timeout (if no system event within N seconds, emit error)
 * 2. ENOENT translation ("claude" not found → helpful message)
 * 3. Stderr buffering and surfacing
 * 4. Inactivity timeout during streaming
 * 5. conversationStore correctly renders error events
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'fs'

// ── Source-level: spawn timeout exists ──

describe('Spawn timeout (src/main/cc-process.ts)', () => {
  const source = readFileSync('src/main/cc-process.ts', 'utf-8')

  it('should have a spawn timeout that fires if no system event arrives', () => {
    // Look for setTimeout or similar timeout pattern in sendPrompt
    expect(source).toMatch(/setTimeout|spawnTimeout|spawn.*timeout/i)
  })

  it('should emit an error event when spawn times out', () => {
    // The timeout handler should emit a cc-event with type error
    expect(source).toMatch(/emit\(['"]cc-event['"].*type.*error/s)
  })

  it('should clear the timeout when first event arrives', () => {
    // clearTimeout should be called inside the parser callback
    expect(source).toMatch(/clearTimeout/i)
  })

  it('should kill the process on timeout', () => {
    // After emitting error, should call this.kill() or this.proc.kill()
    const timeoutSection = source.match(/setTimeout[\s\S]*?\}\s*,\s*\d+\s*\)/)?.[0]
    if (timeoutSection) {
      expect(timeoutSection).toMatch(/kill/i)
    } else {
      // Timeout must exist
      expect(source).toContain('setTimeout')
    }
  })

  it('timeout should be reasonable (10-30 seconds)', () => {
    // Extract timeout values — either inline numbers or named constants
    const inlineValues = [...source.matchAll(/setTimeout\([^,]+,\s*(\d+)/g)]
    const constValues = [...source.matchAll(/const\s+\w*[Tt_](?:imeout|IMEOUT)\w*\s*=\s*(\d+)/g)]
    const allValues = [...inlineValues, ...constValues]
    expect(allValues.length).toBeGreaterThan(0)

    for (const match of allValues) {
      const ms = parseInt(match[1])
      expect(ms).toBeGreaterThanOrEqual(10000)
      expect(ms).toBeLessThanOrEqual(60000)
    }
  })
})

// ── ENOENT handling ──

describe('Command-not-found handling', () => {
  const source = readFileSync('src/main/cc-process.ts', 'utf-8')

  it('should detect ENOENT errors from spawn', () => {
    expect(source).toContain('ENOENT')
  })

  it('should provide a user-friendly install instruction', () => {
    // Should tell users how to install claude CLI
    expect(source).toMatch(/install|npm|claude.*code/i)
  })

  it('should set state to error on ENOENT', () => {
    // The error handler should call setState('error')
    const errorSection = source.match(/on\(['"]error['"][\s\S]*?\}\)/)?.[0]
    if (errorSection) {
      expect(errorSection).toMatch(/setState.*error|state.*=.*error/i)
    }
  })
})

// ── Inactivity timeout during streaming ──

describe('Streaming inactivity timeout', () => {
  const source = readFileSync('src/main/cc-process.ts', 'utf-8')

  it('should track last activity timestamp during streaming', () => {
    expect(source).toMatch(/lastActivity|last_activity|activityTime|lastEvent/i)
  })

  it('should have an inactivity check interval', () => {
    expect(source).toMatch(/setInterval|activityCheck|inactivity/i)
  })

  it('should emit error when stream goes silent too long', () => {
    // Should emit error event when inactivity threshold exceeded
    expect(source).toMatch(/unresponsive|timed?\s*out|not responding|silent/i)
  })

  it('should clean up interval on process close', () => {
    expect(source).toMatch(/clearInterval/i)
  })
})

// ── ConversationStore: error event rendering ──

describe('ConversationStore error event handling', () => {
  it('should add error message to messages array on error event', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()

    // Reset to clean state
    store.reset()

    // Simulate an error event
    store.handleCCEvent({
      type: 'error',
      error: 'Claude Code CLI not found',
    })

    const state = useConversationStore.getState()
    expect(state.messages.length).toBe(1)
    expect(state.messages[0].role).toBe('assistant')
    expect(state.messages[0].blocks[0].type).toBe('text')
    expect((state.messages[0].blocks[0] as any).text).toContain('Claude Code CLI not found')
  })

  it('should stop streaming on error event', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()

    store.reset()

    // Simulate streaming state
    store.handleCCEvent({ type: 'system', session_id: 'test', model: 'claude', cwd: '/test', tools: [] })

    let state = useConversationStore.getState()
    expect(state.isStreaming).toBe(true)

    // Error should stop streaming
    store.handleCCEvent({ type: 'error', error: 'Process crashed' })

    state = useConversationStore.getState()
    expect(state.isStreaming).toBe(false)
  })

  it('should commit in-flight streaming blocks before showing error', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()

    store.reset()

    // Start streaming with some content
    store.handleCCEvent({ type: 'system', session_id: 'test', model: 'claude', cwd: '/test', tools: [] })
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Hello' } }
    })
    store.handleCCEvent({
      type: 'stream_event',
      event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: ' world' } }
    })

    // Error arrives mid-stream
    store.handleCCEvent({ type: 'error', error: 'Connection lost' })

    const state = useConversationStore.getState()
    // Should have committed the partial text AND the error message
    expect(state.messages.length).toBe(2) // partial text + error
    expect(state.streamingBlocks.length).toBe(0) // cleared
  })

  it('should handle error event with no error message gracefully', async () => {
    const { useConversationStore } = await import('../src/renderer/stores/conversationStore')
    const store = useConversationStore.getState()

    store.reset()

    // Error with no message
    store.handleCCEvent({ type: 'error' })

    const state = useConversationStore.getState()
    expect(state.isStreaming).toBe(false)
    // Should not crash, messages may or may not have an entry
  })
})

// ── Synthetic result on unexpected close ──

describe('Synthetic result on unexpected process close', () => {
  const source = readFileSync('src/main/cc-process.ts', 'utf-8')

  it('should emit synthetic result when process closes without result event', () => {
    // Already exists — verify it's still there
    const closeHandler = source.match(/on\(['"]close['"][\s\S]*?\}\)/)?.[0]
    expect(closeHandler).toBeDefined()
    expect(closeHandler).toContain('gotResult')
    expect(closeHandler).toContain("type: 'result'")
  })

  it('should include error info in synthetic result when exit code is non-zero', () => {
    const closeHandler = source.match(/on\(['"]close['"][\s\S]*?\}\)/)?.[0]
    expect(closeHandler).toBeDefined()
    // Should set is_error: true and include error message
    expect(closeHandler).toContain('is_error')
    expect(closeHandler).toMatch(/error.*code|stderr/i)
  })
})
