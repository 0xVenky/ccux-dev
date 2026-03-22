/**
 * CCUX Permission System — Single Source of Truth
 *
 * Evaluates whether a tool should be allowed, denied, or asked about
 * based on the current permission mode and always-allow rules.
 *
 * Layered evaluation order:
 *   0. Always-safe tools (Read, Glob, Grep, etc.)
 *   1. Zen mode — allow everything except lethal bash
 *   2. Dangerous bash — deny in ALL non-Zen modes
 *   3. Plan mode — deny all modifications
 *   4. Accept Edits — auto-allow file ops
 *   5. User's "Always Allow" rules
 *   6. Safe read-only bash (no chains)
 *   7. Everything else → ask user
 */

export type PermissionAction = 'allow' | 'deny' | 'ask'

export interface PermissionDecision {
  action: PermissionAction
  reason?: string
}

export type C4PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'zen'

// ── ALWAYS_SAFE: tools that never need permission in any mode ──

const ALWAYS_SAFE = new Set([
  'Read', 'Glob', 'Grep', 'LS',
  'WebFetch', 'WebSearch',
  'Task', 'TodoRead', 'TodoWrite',
  'BashOutput', 'ExitPlanMode',
])

// ── Dangerous bash patterns: blocked even in Zen mode ──

const DANGEROUS_PATTERNS = [
  /rm\s+-rf\s+\//,              // rm -rf with absolute root
  /rm\s+-rf\s+~/,               // rm -rf home directory
  /:()\s*\{\s*:|:&\s*\};:/,     // fork bomb
  /mkfs\./,                     // format filesystem
  /dd\s+if=/,                   // raw disk copy
  />\s*\/dev\/sd/,              // overwrite block device
  /chmod\s+-R\s+777\s+\//,     // chmod 777 from root
]

export function isDangerousBash(command: string): boolean {
  return DANGEROUS_PATTERNS.some(p => p.test(command))
}

// ── Safe read-only bash: auto-allowed without asking ──

const CHAIN_OPERATORS = /&&|\|\||;|\|[^|]|`|\$\(|>>?|</

const SAFE_READONLY_PATTERNS = [
  /^ls(\s|$)/,
  /^cat\s/,
  /^head\s/,
  /^tail\s/,
  /^wc(\s|$)/,
  /^pwd$/,
  /^echo\s/,
  /^which\s/,
  /^type\s/,
  /^file\s/,
  /^stat\s/,
  /^du(\s|$)/,
  /^df(\s|$)/,
  /^env$/,
  /^printenv/,
  /^uname/,
  /^whoami$/,
  /^date$/,
  /^uptime$/,
  /^git\s+(status|log|diff|show|branch|remote|tag|stash\s+list|ls-files|rev-parse)(\s|$)/,
  /^(node|npm|npx|python|python3|ruby|go|rustc|cargo|java|javac)\s+(--version|-v|-V)$/,
  /^npm\s+(ls|list|info|view|outdated|why)(\s|$)/,
  /^cargo\s+(--version)$/,
  /^tree(\s|$)/,
  /^less\s/,
  /^more\s/,
  /^diff\s/,
  /^md5(sum)?\s/,
  /^sha256sum\s/,
  /^realpath\s/,
  /^dirname\s/,
  /^basename\s/,
]

export function isSafeReadOnlyBash(command: string): boolean {
  const trimmed = command.trim()
  // Chained commands are never auto-safe
  if (CHAIN_OPERATORS.test(trimmed)) return false
  // Must match a known safe pattern
  return SAFE_READONLY_PATTERNS.some(p => p.test(trimmed))
}

// ── Always-allow rule matching ──

export function matchesAlwaysAllowRule(
  tool: string,
  input: Record<string, unknown>,
  rules: string[]
): boolean {
  for (const rule of rules) {
    // Exact tool match: "Write" matches Write tool
    if (rule === tool) return true

    // Bash prefix match: "Bash(npm:*)" matches bash commands starting with "npm"
    if (tool === 'Bash' && rule.startsWith('Bash(') && rule.endsWith(')')) {
      const pattern = rule.slice(5, -1).replace(':*', '')
      const command = (input.command as string) || ''
      const firstWord = command.trim().split(/\s+/)[0]
      if (firstWord === pattern) return true
    }

    // MCP wildcard: "mcp__github__*" matches all GitHub MCP tools
    if (tool.startsWith('mcp__') && rule.endsWith('*')) {
      const prefix = rule.slice(0, -1)
      if (tool.startsWith(prefix)) return true
    }
  }
  return false
}

// ── Main evaluation function ──

export function evaluatePermission(
  toolName: string,
  toolInput: Record<string, unknown>,
  mode: C4PermissionMode,
  alwaysAllowRules: string[] = []
): PermissionDecision {

  // ── LAYER 0: Tools that are ALWAYS safe in ALL modes ──
  if (ALWAYS_SAFE.has(toolName)) {
    return { action: 'allow' }
  }

  // ── LAYER 1: Zen mode — allow everything except lethal bash ──
  if (mode === 'zen') {
    if (toolName === 'Bash' && isDangerousBash((toolInput.command as string) || '')) {
      return { action: 'deny', reason: 'Blocked: dangerous command even in Zen mode' }
    }
    return { action: 'allow' }
  }

  // ── LAYER 2: Dangerous bash — deny in ALL non-Zen modes ──
  if (toolName === 'Bash' && isDangerousBash((toolInput.command as string) || '')) {
    return { action: 'deny', reason: 'Blocked: dangerous command pattern' }
  }

  // ── LAYER 3: Plan mode — deny all modifications ──
  if (mode === 'plan') {
    if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'KillShell'].includes(toolName)) {
      return { action: 'deny', reason: 'Plan mode — read only, no modifications allowed' }
    }
    if (toolName === 'Bash') {
      if (isSafeReadOnlyBash((toolInput.command as string) || '')) {
        return { action: 'allow' }
      }
      return { action: 'deny', reason: 'Plan mode — only read-only commands allowed' }
    }
    if (toolName.startsWith('mcp__')) {
      return { action: 'deny', reason: 'Plan mode — no external tool calls allowed' }
    }
  }

  // ── LAYER 4: Accept Edits mode — auto-allow file ops ──
  if (mode === 'acceptEdits') {
    if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(toolName)) {
      return { action: 'allow' }
    }
  }

  // ── LAYER 5: Check user's "Always Allow" rules ──
  if (matchesAlwaysAllowRule(toolName, toolInput, alwaysAllowRules)) {
    return { action: 'allow' }
  }

  // ── LAYER 6: Safe read-only bash (applies in Default and Accept Edits) ──
  if (toolName === 'Bash') {
    if (isSafeReadOnlyBash((toolInput.command as string) || '')) {
      return { action: 'allow' }
    }
    return { action: 'ask' }
  }

  // ── LAYER 7: Everything else — ask the user ──
  return { action: 'ask' }
}

// ── Build always-allow rule from tool approval ──

export function buildAlwaysAllowRule(toolName: string, toolInput: Record<string, unknown>): string {
  if (toolName === 'Bash') {
    const command = ((toolInput.command as string) || '').trim()
    const firstWord = command.split(/\s+/)[0]
    return firstWord ? `Bash(${firstWord}:*)` : 'Bash'
  }
  return toolName
}
