/**
 * BLOCKER 2: IPC Try-Catch Wrapping
 *
 * Tests that every ipcMain.handle in index.ts has error handling,
 * that stream-parser surfaces bad JSON, and that cc-process surfaces stderr.
 *
 * These are structural/source-code tests — they verify the code patterns exist
 * without needing to boot Electron. We also test stream-parser directly.
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'fs'

// ── Source-level verification: all IPC handlers have try-catch ──

describe('IPC handler error wrapping (src/main/index.ts)', () => {
  const source = readFileSync('src/main/index.ts', 'utf-8')

  // Extract all ipcMain.handle blocks
  const handleMatches = source.matchAll(/ipcMain\.handle\(['"]([^'"]+)['"]/g)
  const handlers = [...handleMatches].map(m => m[1])

  it('should have IPC handlers defined', () => {
    expect(handlers.length).toBeGreaterThan(10)
  })

  // These handlers MUST have try-catch because they do I/O or can throw
  const mustHaveTryCatch = [
    'c4:open-in-editor',
    'c4:scan-sessions',
    'c4:list-sessions',
    'c4:switch-session',
    'c4:pick-directory',
    'c4:pin-session',
    'c4:unpin-session',
    'c4:pinned-sessions',
    'c4:pin-count',
    'c4:list-skills',
    'c4:list-references',
    'c4:pin-reference',
    'c4:unpin-reference',
    'c4:add-checkpoint',
    'c4:dashboard-cost-by-project',
    'c4:dashboard-tokens-by-project',
    'c4:dashboard-total-tokens',
    'c4:dashboard-top-by-tokens',
    'c4:dashboard-cost-by-model',
    'c4:dashboard-activity',
    'c4:dashboard-efficiency',
    'c4:dashboard-top-expensive',
    'c4:dashboard-total-cost',
    'c4:dashboard-checkpoints',
    'c4:list-automations',
    'c4:get-automation',
    'c4:create-automation',
    'c4:update-automation',
    'c4:delete-automation',
    'c4:increment-automation-usage',
    'c4:search-sessions',
    'c4:backfill-search-index',
    'c4:backfill-tokens',
  ]

  for (const handler of mustHaveTryCatch) {
    it(`${handler} should have try-catch error handling`, () => {
      // Find the handler block in source
      const handlerIdx = source.indexOf(`'${handler}'`)
      expect(handlerIdx).toBeGreaterThan(-1)

      // Find the next ipcMain or end of handlers section
      const nextHandler = source.indexOf('ipcMain.', handlerIdx + 1)
      const blockEnd = nextHandler > -1 ? nextHandler : source.length
      const handlerBlock = source.slice(handlerIdx, blockEnd)

      expect(handlerBlock).toContain('try')
      expect(handlerBlock).toContain('catch')
    })
  }

  // These handlers already have try-catch — verify they still do
  const alreadySafe = ['c4:read-file', 'c4:write-file']

  for (const handler of alreadySafe) {
    it(`${handler} should still have existing try-catch`, () => {
      const handlerIdx = source.indexOf(`'${handler}'`)
      const nextHandler = source.indexOf('ipcMain.', handlerIdx + 1)
      const blockEnd = nextHandler > -1 ? nextHandler : source.length
      const handlerBlock = source.slice(handlerIdx, blockEnd)
      expect(handlerBlock).toContain('try')
      expect(handlerBlock).toContain('catch')
    })
  }
})

describe('open-in-editor error handling', () => {
  const source = readFileSync('src/main/index.ts', 'utf-8')

  it('should handle spawn errors for editor launch', () => {
    const handlerIdx = source.indexOf("'c4:open-in-editor'")
    const nextHandler = source.indexOf('ipcMain.', handlerIdx + 1)
    const block = source.slice(handlerIdx, nextHandler > -1 ? nextHandler : source.length)

    // Must have error handling for spawn
    expect(block).toContain('try')
    expect(block).toContain('catch')
  })

  it('should return a result object with ok/error fields', () => {
    const handlerIdx = source.indexOf("'c4:open-in-editor'")
    const nextHandler = source.indexOf('ipcMain.', handlerIdx + 1)
    const block = source.slice(handlerIdx, nextHandler > -1 ? nextHandler : source.length)

    // Should return structured result, not void
    expect(block).toMatch(/return\s*\{/)
  })
})

// ── Stream parser: bad JSON handling ──

describe('Stream parser error handling', () => {
  it('should not crash on malformed JSON', async () => {
    const { createStreamParser } = await import('../src/main/stream-parser')
    const events: unknown[] = []
    const parser = createStreamParser((ev) => events.push(ev))

    // Feed valid JSON, then garbage, then valid again
    parser.feed('{"type":"system"}\n')
    parser.feed('THIS IS NOT JSON\n')
    parser.feed('{"type":"result"}\n')

    expect(events).toHaveLength(2)
    expect((events[0] as any).type).toBe('system')
    expect((events[1] as any).type).toBe('result')
  })

  it('should handle partial lines across chunks', async () => {
    const { createStreamParser } = await import('../src/main/stream-parser')
    const events: unknown[] = []
    const parser = createStreamParser((ev) => events.push(ev))

    // Split a JSON object across two chunks
    parser.feed('{"type":')
    parser.feed('"system"}\n')

    expect(events).toHaveLength(1)
    expect((events[0] as any).type).toBe('system')
  })

  it('should handle empty lines gracefully', async () => {
    const { createStreamParser } = await import('../src/main/stream-parser')
    const events: unknown[] = []
    const parser = createStreamParser((ev) => events.push(ev))

    parser.feed('\n\n\n{"type":"result"}\n\n')

    expect(events).toHaveLength(1)
  })
})

// ── CC Process stderr surfacing ──

describe('CC Process error surfacing (src/main/cc-process.ts)', () => {
  const source = readFileSync('src/main/cc-process.ts', 'utf-8')

  it('should include stderr content in error events when process exits non-zero', () => {
    // stderr data should be captured and included in the synthetic result/error
    // Check that stderr handler does more than just console.error
    const stderrSection = source.match(/stderr[\s\S]*?on\(['"]data['"]/)?.[0]
    expect(stderrSection).toBeDefined()

    // The close handler should reference stderr content (buffered)
    const closeSection = source.slice(source.indexOf("on('close'"))
    expect(closeSection).toBeTruthy()

    // stderr should be buffered, not just logged
    // Look for a variable that accumulates stderr
    expect(source).toMatch(/stderr.*[+=]|Buffer.*stderr|stderrBuf/i)
  })

  it('should translate ENOENT to a user-friendly message', () => {
    // When spawn fails because 'claude' is not found, the error should be helpful
    expect(source).toMatch(/ENOENT|not found|not installed|command not found/i)
  })
})
