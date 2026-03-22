/**
 * Permission System Tests — Hook-Based Architecture
 *
 * The permission system now uses a PreToolUse HTTP hook server.
 * CC calls the hook before each tool execution. The hook server
 * evaluates permissions via evaluatePermission() and either
 * responds immediately or holds the response for user input.
 *
 * Tests cover:
 * 1. evaluatePermission() — the core decision function
 * 2. Store: pendingPermissions state management
 * 3. Hook server config injection/removal (source verification)
 * 4. CC process: simplified CLI flags (source verification)
 * 5. IPC bridge: new permission methods (source verification)
 * 6. PermissionCard: hook-based UI (source verification)
 */

import { useConversationStore } from '../src/renderer/stores/conversationStore'
import { evaluatePermission, isDangerousBash, isSafeReadOnlyBash, matchesAlwaysAllowRule, buildAlwaysAllowRule } from '../src/main/permissions'
import { readFileSync } from 'fs'
import { join } from 'path'

// ── Helpers ──

function store() {
  return useConversationStore.getState()
}

function resetStore() {
  store().reset()
}

beforeEach(() => {
  resetStore()
  vi.restoreAllMocks()
})

// ═══════════════════════════════════════════════════════════════
// 1. evaluatePermission() — Core Decision Function
// ═══════════════════════════════════════════════════════════════

describe('evaluatePermission: always-safe tools', () => {
  const safes = ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Task', 'TodoRead', 'TodoWrite', 'BashOutput', 'ExitPlanMode']
  for (const tool of safes) {
    it(`auto-allows ${tool} in all modes`, () => {
      for (const mode of ['default', 'acceptEdits', 'plan', 'zen'] as const) {
        expect(evaluatePermission(tool, {}, mode).action).toBe('allow')
      }
    })
  }
})

describe('evaluatePermission: Zen mode', () => {
  it('allows everything in Zen', () => {
    expect(evaluatePermission('Write', { file_path: '/x' }, 'zen').action).toBe('allow')
    expect(evaluatePermission('Bash', { command: 'npm install' }, 'zen').action).toBe('allow')
    expect(evaluatePermission('mcp__github__list_issues', {}, 'zen').action).toBe('allow')
  })

  it('denies dangerous bash even in Zen', () => {
    expect(evaluatePermission('Bash', { command: 'rm -rf /' }, 'zen').action).toBe('deny')
    expect(evaluatePermission('Bash', { command: 'mkfs.ext4 /dev/sda' }, 'zen').action).toBe('deny')
  })
})

describe('evaluatePermission: dangerous bash', () => {
  it('denies rm -rf /', () => {
    expect(evaluatePermission('Bash', { command: 'rm -rf /' }, 'default').action).toBe('deny')
  })
  it('denies rm -rf ~', () => {
    expect(evaluatePermission('Bash', { command: 'rm -rf ~' }, 'default').action).toBe('deny')
  })
  it('denies mkfs', () => {
    expect(evaluatePermission('Bash', { command: 'mkfs.ext4 /dev/sda' }, 'default').action).toBe('deny')
  })
  it('denies dd if=', () => {
    expect(evaluatePermission('Bash', { command: 'dd if=/dev/zero of=/dev/sda' }, 'default').action).toBe('deny')
  })
  it('denies chmod -R 777 /', () => {
    expect(evaluatePermission('Bash', { command: 'chmod -R 777 /' }, 'default').action).toBe('deny')
  })
})

describe('evaluatePermission: plan mode', () => {
  it('denies Write in plan mode', () => {
    const d = evaluatePermission('Write', { file_path: '/x' }, 'plan')
    expect(d.action).toBe('deny')
    expect(d.reason).toMatch(/Plan mode/)
  })
  it('denies Edit in plan mode', () => {
    expect(evaluatePermission('Edit', { file_path: '/x' }, 'plan').action).toBe('deny')
  })
  it('denies MultiEdit in plan mode', () => {
    expect(evaluatePermission('MultiEdit', { file_path: '/x' }, 'plan').action).toBe('deny')
  })
  it('denies state-changing bash in plan mode', () => {
    expect(evaluatePermission('Bash', { command: 'npm install' }, 'plan').action).toBe('deny')
  })
  it('allows safe read-only bash in plan mode', () => {
    expect(evaluatePermission('Bash', { command: 'git status' }, 'plan').action).toBe('allow')
    expect(evaluatePermission('Bash', { command: 'ls -la' }, 'plan').action).toBe('allow')
  })
  it('denies MCP tools in plan mode', () => {
    expect(evaluatePermission('mcp__github__list_issues', {}, 'plan').action).toBe('deny')
  })
})

describe('evaluatePermission: acceptEdits mode', () => {
  it('allows Write in acceptEdits', () => {
    expect(evaluatePermission('Write', { file_path: '/x' }, 'acceptEdits').action).toBe('allow')
  })
  it('allows Edit in acceptEdits', () => {
    expect(evaluatePermission('Edit', { file_path: '/x' }, 'acceptEdits').action).toBe('allow')
  })
  it('allows MultiEdit in acceptEdits', () => {
    expect(evaluatePermission('MultiEdit', { file_path: '/x' }, 'acceptEdits').action).toBe('allow')
  })
  it('allows NotebookEdit in acceptEdits', () => {
    expect(evaluatePermission('NotebookEdit', {}, 'acceptEdits').action).toBe('allow')
  })
  it('asks for state-changing bash in acceptEdits', () => {
    expect(evaluatePermission('Bash', { command: 'npm install' }, 'acceptEdits').action).toBe('ask')
  })
  it('allows safe read-only bash in acceptEdits', () => {
    expect(evaluatePermission('Bash', { command: 'ls -la' }, 'acceptEdits').action).toBe('allow')
  })
})

describe('evaluatePermission: default mode', () => {
  it('asks for Write in default mode', () => {
    expect(evaluatePermission('Write', { file_path: '/x' }, 'default').action).toBe('ask')
  })
  it('asks for state-changing bash', () => {
    expect(evaluatePermission('Bash', { command: 'npm install' }, 'default').action).toBe('ask')
  })
  it('allows safe read-only bash', () => {
    expect(evaluatePermission('Bash', { command: 'ls -la' }, 'default').action).toBe('allow')
    expect(evaluatePermission('Bash', { command: 'git status' }, 'default').action).toBe('allow')
    expect(evaluatePermission('Bash', { command: 'echo hello' }, 'default').action).toBe('allow')
  })
  it('asks for MCP tools', () => {
    expect(evaluatePermission('mcp__github__list_issues', {}, 'default').action).toBe('ask')
  })
})

describe('evaluatePermission: always-allow rules', () => {
  it('allows Write with matching rule', () => {
    expect(evaluatePermission('Write', {}, 'default', ['Write']).action).toBe('allow')
  })
  it('allows Bash(npm:*) for npm commands', () => {
    expect(evaluatePermission('Bash', { command: 'npm install' }, 'default', ['Bash(npm:*)']).action).toBe('allow')
    expect(evaluatePermission('Bash', { command: 'npm test' }, 'default', ['Bash(npm:*)']).action).toBe('allow')
  })
  it('does NOT allow Bash(npm:*) for non-npm commands', () => {
    expect(evaluatePermission('Bash', { command: 'python script.py' }, 'default', ['Bash(npm:*)']).action).toBe('ask')
  })
  it('allows MCP wildcard rules', () => {
    expect(evaluatePermission('mcp__github__list_issues', {}, 'default', ['mcp__github__*']).action).toBe('allow')
  })
})

// ═══════════════════════════════════════════════════════════════
// 2. Bash Classification Helpers
// ═══════════════════════════════════════════════════════════════

describe('isDangerousBash', () => {
  it('detects rm -rf /', () => expect(isDangerousBash('rm -rf /')).toBe(true))
  it('detects rm -rf ~', () => expect(isDangerousBash('rm -rf ~')).toBe(true))
  it('detects mkfs', () => expect(isDangerousBash('mkfs.ext4 /dev/sda')).toBe(true))
  it('detects dd if=', () => expect(isDangerousBash('dd if=/dev/zero')).toBe(true))
  it('does not flag normal rm', () => expect(isDangerousBash('rm file.txt')).toBe(false))
  it('does not flag ls', () => expect(isDangerousBash('ls -la')).toBe(false))
})

describe('isSafeReadOnlyBash', () => {
  it('allows ls', () => expect(isSafeReadOnlyBash('ls -la')).toBe(true))
  it('allows git status', () => expect(isSafeReadOnlyBash('git status')).toBe(true))
  it('allows echo', () => expect(isSafeReadOnlyBash('echo hello')).toBe(true))
  it('allows pwd', () => expect(isSafeReadOnlyBash('pwd')).toBe(true))
  it('rejects chained commands', () => expect(isSafeReadOnlyBash('ls && rm file')).toBe(false))
  it('rejects pipes', () => expect(isSafeReadOnlyBash('ls | grep foo')).toBe(false))
  it('rejects npm install', () => expect(isSafeReadOnlyBash('npm install')).toBe(false))
  it('rejects redirects', () => expect(isSafeReadOnlyBash('echo foo > file')).toBe(false))
})

describe('matchesAlwaysAllowRule', () => {
  it('matches exact tool name', () => {
    expect(matchesAlwaysAllowRule('Write', {}, ['Write'])).toBe(true)
  })
  it('matches Bash prefix rule', () => {
    expect(matchesAlwaysAllowRule('Bash', { command: 'npm install' }, ['Bash(npm:*)'])).toBe(true)
  })
  it('does not match wrong Bash prefix', () => {
    expect(matchesAlwaysAllowRule('Bash', { command: 'python x.py' }, ['Bash(npm:*)'])).toBe(false)
  })
  it('matches MCP wildcard', () => {
    expect(matchesAlwaysAllowRule('mcp__github__list_issues', {}, ['mcp__github__*'])).toBe(true)
  })
})

describe('buildAlwaysAllowRule', () => {
  it('builds Bash prefix rule', () => {
    expect(buildAlwaysAllowRule('Bash', { command: 'npm install express' })).toBe('Bash(npm:*)')
  })
  it('builds exact tool rule for non-Bash', () => {
    expect(buildAlwaysAllowRule('Write', { file_path: '/x' })).toBe('Write')
  })
})

// ═══════════════════════════════════════════════════════════════
// 3. Store: Hook-Based Pending Permissions
// ═══════════════════════════════════════════════════════════════

describe('Pending permissions state', () => {
  it('addPendingPermission adds to pendingPermissions', () => {
    store().addPendingPermission({ requestId: 'r1', toolName: 'Bash', toolInput: { command: 'npm install' }, toolUseId: 'tu1' })
    expect(store().pendingPermissions).toHaveLength(1)
    expect(store().pendingPermissions[0].requestId).toBe('r1')
  })

  it('removePendingPermission removes by requestId', () => {
    store().addPendingPermission({ requestId: 'r1', toolName: 'Bash', toolInput: {}, toolUseId: 'tu1' })
    store().addPendingPermission({ requestId: 'r2', toolName: 'Write', toolInput: {}, toolUseId: 'tu2' })
    store().removePendingPermission('r1')
    expect(store().pendingPermissions).toHaveLength(1)
    expect(store().pendingPermissions[0].requestId).toBe('r2')
  })

  it('resolvePermission removes from pending and calls IPC', () => {
    const spy = vi.spyOn(window.c4, 'resolvePermission')
    store().addPendingPermission({ requestId: 'r1', toolName: 'Bash', toolInput: { command: 'npm test' }, toolUseId: 'tu1' })
    store().resolvePermission('r1', 'allow', false)

    expect(store().pendingPermissions).toHaveLength(0)
    expect(spy).toHaveBeenCalledWith('r1', 'allow', false, undefined)
  })

  it('resolvePermission passes toolInputs when persist=true', () => {
    const spy = vi.spyOn(window.c4, 'resolvePermission')
    store().addPendingPermission({ requestId: 'r1', toolName: 'Bash', toolInput: { command: 'npm test' }, toolUseId: 'tu1' })
    store().resolvePermission('r1', 'allow', true)

    expect(spy).toHaveBeenCalledWith('r1', 'allow', true, { Bash: { command: 'npm test' } })
  })

  it('resolveAllPermissions resolves all pending', () => {
    const spy = vi.spyOn(window.c4, 'resolvePermission')
    store().addPendingPermission({ requestId: 'r1', toolName: 'Bash', toolInput: {}, toolUseId: 'tu1' })
    store().addPendingPermission({ requestId: 'r2', toolName: 'Write', toolInput: {}, toolUseId: 'tu2' })
    store().resolveAllPermissions('deny', false)

    expect(store().pendingPermissions).toHaveLength(0)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('setPermissionMode syncs to main process', () => {
    const spy = vi.spyOn(window.c4, 'setPermissionMode')
    store().setPermissionMode('zen')
    expect(store().permissionMode).toBe('zen')
    expect(spy).toHaveBeenCalledWith('zen')
  })

  it('reset clears pendingPermissions', () => {
    store().addPendingPermission({ requestId: 'r1', toolName: 'Bash', toolInput: {}, toolUseId: 'tu1' })
    store().reset()
    expect(store().pendingPermissions).toHaveLength(0)
  })
})

// ═══════════════════════════════════════════════════════════════
// 4. Tool Result Correlation (simplified — no permission detection)
// ═══════════════════════════════════════════════════════════════

describe('Tool result correlation', () => {
  function emitAssistant(toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>) {
    store().handleCCEvent({
      type: 'assistant',
      message: {
        id: 'msg-test',
        stop_reason: 'tool_use',
        content: toolUses.map(t => ({ type: 'tool_use', id: t.id, name: t.name, input: t.input })),
        usage: { input_tokens: 100, output_tokens: 50 },
      },
    })
  }

  function emitToolResult(results: Array<{ tool_use_id: string; content: string; is_error: boolean }>) {
    store().handleCCEvent({
      type: 'user',
      message: {
        content: results.map(r => ({
          type: 'tool_result',
          tool_use_id: r.tool_use_id,
          content: r.content,
          is_error: r.is_error,
        })),
      },
    })
  }

  it('correlates tool results with tool_use blocks', () => {
    emitAssistant([{ id: 'tu-1', name: 'Bash', input: { command: 'ls' } }])
    emitToolResult([{ tool_use_id: 'tu-1', content: 'file1 file2', is_error: false }])

    const msg = store().messages.find(m =>
      m.blocks.some(b => b.type === 'tool_use' && b.id === 'tu-1')
    )
    expect(msg).toBeTruthy()
    const toolBlock = msg!.blocks.find(b => b.type === 'tool_use' && b.id === 'tu-1')
    expect(toolBlock?.result?.content).toBe('file1 file2')
    expect(toolBlock?.result?.is_error).toBe(false)
  })

  it('does NOT add to pendingPermissions from tool results (hook handles this)', () => {
    emitAssistant([{ id: 'tu-2', name: 'Bash', input: { command: 'npm install' } }])
    emitToolResult([{ tool_use_id: 'tu-2', content: 'Permission denied', is_error: true }])

    // No permission detection in the store — hook server handles it
    expect(store().pendingPermissions).toHaveLength(0)
  })
})

// ═══════════════════════════════════════════════════════════════
// 5. Source Verification: Hook Server
// ═══════════════════════════════════════════════════════════════

describe('Hook server (hook-server.ts)', () => {
  const src = readFileSync(join(__dirname, '../src/main/hook-server.ts'), 'utf-8')

  it('has POST /hook endpoint', () => {
    expect(src).toMatch(/POST.*\/hook/)
  })

  it('calls evaluatePermission', () => {
    expect(src).toMatch(/evaluatePermission/)
  })

  it('has pending request management', () => {
    expect(src).toMatch(/pending/)
    expect(src).toMatch(/resolvePermission/)
  })

  it('has 60-second auto-deny timeout', () => {
    expect(src).toMatch(/60_000|60000/)
  })

  it('responds with hookSpecificOutput format', () => {
    expect(src).toMatch(/hookSpecificOutput/)
    expect(src).toMatch(/permissionDecision/)
  })

  it('has injectHookConfig for ~/.claude/settings.json', () => {
    expect(src).toMatch(/injectHookConfig/)
    expect(src).toMatch(/settings\.json/)
  })

  it('has removeHookConfig cleanup', () => {
    expect(src).toMatch(/removeHookConfig/)
  })

  it('binds to 127.0.0.1 only (no network exposure)', () => {
    expect(src).toMatch(/127\.0\.0\.1/)
  })

  it('cleans up on client disconnect', () => {
    expect(src).toMatch(/res\.on\('close'/)
  })
})

// ═══════════════════════════════════════════════════════════════
// 6. Source Verification: CC Process (simplified)
// ═══════════════════════════════════════════════════════════════

describe('CC process (cc-process.ts)', () => {
  const src = readFileSync(join(__dirname, '../src/main/cc-process.ts'), 'utf-8')

  it('uses --permission-mode default', () => {
    expect(src).toMatch(/--permission-mode.*default/)
  })

  it('does NOT use --allowedTools', () => {
    expect(src).not.toMatch(/--allowedTools/)
  })

  it('does NOT use --disallowedTools', () => {
    expect(src).not.toMatch(/--disallowedTools/)
  })

  it('does NOT use dontAsk', () => {
    expect(src).not.toMatch(/dontAsk/)
  })

  it('sendPrompt has no permissionMode or extraAllowedTools params', () => {
    // Should just be (prompt, resumeSessionId, cwd)
    expect(src).toMatch(/sendPrompt\(prompt.*resumeSessionId.*cwd/)
    expect(src).not.toMatch(/extraAllowedTools/)
  })
})

// ═══════════════════════════════════════════════════════════════
// 7. Source Verification: Main Process
// ═══════════════════════════════════════════════════════════════

describe('Main process (index.ts)', () => {
  const src = readFileSync(join(__dirname, '../src/main/index.ts'), 'utf-8')

  it('starts HookServer on app ready', () => {
    expect(src).toMatch(/hookServer.*start/)
    expect(src).toMatch(/injectHookConfig/)
  })

  it('cleans up hook config on quit', () => {
    expect(src).toMatch(/removeHookConfig/)
    expect(src).toMatch(/before-quit|window-all-closed/)
  })

  it('has crash cleanup handlers', () => {
    expect(src).toMatch(/uncaughtException/)
    expect(src).toMatch(/SIGTERM/)
    expect(src).toMatch(/SIGINT/)
  })

  it('has c4:resolve-permission IPC handler', () => {
    expect(src).toMatch(/c4:resolve-permission/)
  })

  it('has c4:set-permission-mode IPC handler', () => {
    expect(src).toMatch(/c4:set-permission-mode/)
  })

  it('does NOT have c4:approve-tool-use handler', () => {
    expect(src).not.toMatch(/c4:approve-tool-use/)
  })

  it('does NOT have c4:resume-after-apply handler', () => {
    expect(src).not.toMatch(/c4:resume-after-apply/)
  })

  it('persists always-allow rules on persist=true', () => {
    expect(src).toMatch(/addAlwaysAllowRule/)
  })
})

// ═══════════════════════════════════════════════════════════════
// 8. Source Verification: Preload Bridge
// ═══════════════════════════════════════════════════════════════

describe('Preload bridge (preload/index.ts)', () => {
  const src = readFileSync(join(__dirname, '../src/preload/index.ts'), 'utf-8')

  it('has resolvePermission method', () => {
    expect(src).toMatch(/resolvePermission/)
  })

  it('has setPermissionMode method', () => {
    expect(src).toMatch(/setPermissionMode/)
  })

  it('has onPermissionRequest event listener', () => {
    expect(src).toMatch(/onPermissionRequest/)
    expect(src).toMatch(/c4:permission-request/)
  })

  it('uses contextBridge.exposeInMainWorld (not raw ipcRenderer)', () => {
    expect(src).toMatch(/contextBridge\.exposeInMainWorld/)
  })
})

// ═══════════════════════════════════════════════════════════════
// 9. Source Verification: PermissionCard
// ═══════════════════════════════════════════════════════════════

describe('PermissionCard (PermissionCard.tsx)', () => {
  const src = readFileSync(join(__dirname, '../src/renderer/components/Conversation/PermissionCard.tsx'), 'utf-8')

  it('reads pendingPermissions from store', () => {
    expect(src).toMatch(/pendingPermissions/)
  })

  it('calls resolvePermission for approve/deny', () => {
    expect(src).toMatch(/resolvePermission/)
    // Does NOT use old approveToolUse/denyToolUse
    expect(src).not.toMatch(/approveToolUse/)
    expect(src).not.toMatch(/denyToolUse/)
  })

  it('has 60-second auto-deny timeout', () => {
    expect(src).toMatch(/TIMEOUT_SECONDS/)
    expect(src).toMatch(/Auto-deny in/)
  })

  it('has Allow once, Always allow, and Deny buttons', () => {
    expect(src).toMatch(/Allow once/)
    expect(src).toMatch(/Always allow/)
    expect(src).toMatch(/Deny/)
  })

  it('has Apply edit for file write tools', () => {
    expect(src).toMatch(/FILE_WRITE_TOOLS/)
    expect(src).toMatch(/Apply edit/)
  })

  it('has batch actions for multiple permissions', () => {
    expect(src).toMatch(/Allow all once/)
    expect(src).toMatch(/Always allow all/)
    expect(src).toMatch(/Deny all/)
  })
})

// ═══════════════════════════════════════════════════════════════
// 10. Source Verification: Permission Module
// ═══════════════════════════════════════════════════════════════

describe('Permission module (permissions.ts)', () => {
  const src = readFileSync(join(__dirname, '../src/main/permissions.ts'), 'utf-8')

  it('exports evaluatePermission', () => {
    expect(src).toMatch(/export function evaluatePermission/)
  })

  it('has 7 evaluation layers', () => {
    for (const layer of ['LAYER 0', 'LAYER 1', 'LAYER 2', 'LAYER 3', 'LAYER 4', 'LAYER 5', 'LAYER 6', 'LAYER 7']) {
      expect(src).toContain(layer)
    }
  })

  it('supports 4 modes: default, acceptEdits, plan, yolo', () => {
    expect(src).toContain("'zen'")
    expect(src).toContain("'plan'")
    expect(src).toContain("'acceptEdits'")
  })
})

// ═══════════════════════════════════════════════════════════════
// 11. No Post-Denial Code in Renderer
// ═══════════════════════════════════════════════════════════════

describe('No post-denial code in renderer', () => {
  const storeSrc = readFileSync(join(__dirname, '../src/renderer/stores/conversationStore.ts'), 'utf-8')

  it('does NOT have classifyDeniedTool', () => {
    expect(storeSrc).not.toMatch(/classifyDeniedTool/)
  })

  it('does NOT have isDangerousBash in store', () => {
    expect(storeSrc).not.toMatch(/isDangerousBash/)
  })

  it('does NOT have isSafeReadOnlyBash in store', () => {
    expect(storeSrc).not.toMatch(/isSafeReadOnlyBash/)
  })

  it('does NOT have deniedTools state', () => {
    expect(storeSrc).not.toMatch(/deniedTools:/)
  })

  it('does NOT have toolDenialCount state', () => {
    expect(storeSrc).not.toMatch(/toolDenialCount/)
  })

  it('does NOT have approvedToolUseIds state', () => {
    expect(storeSrc).not.toMatch(/approvedToolUseIds/)
  })

  it('does NOT call approveToolUse', () => {
    expect(storeSrc).not.toMatch(/window\.c4\.approveToolUse/)
  })

  it('uses pendingPermissions instead', () => {
    expect(storeSrc).toMatch(/pendingPermissions/)
    expect(storeSrc).toMatch(/addPendingPermission/)
    expect(storeSrc).toMatch(/resolvePermission/)
  })
})

// ═══════════════════════════════════════════════════════════════
// 12. C4 Never Writes to CC Settings (project-level)
// ═══════════════════════════════════════════════════════════════

describe('C4 never writes to project-level CC settings', () => {
  const mainSrc = readFileSync(join(__dirname, '../src/main/index.ts'), 'utf-8')

  it('does not write to .claude/settings.local.json', () => {
    expect(mainSrc).not.toMatch(/settings\.local\.json/)
  })

  it('does not write to CC session JSONL files', () => {
    expect(mainSrc).not.toMatch(/\.jsonl.*write|writeFile.*\.jsonl/)
  })
})
