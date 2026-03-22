interface GitStatus {
  branch: string
  added: number
  modified: number
  deleted: number
  staged: number
  isClean: boolean
  hasGit: boolean
}

interface GitBranches {
  current: string
  all: string[]
}

interface GitFileStatus {
  path: string
  status: string
  staged: boolean
}

interface GitResult {
  ok: boolean
  error?: string
  hash?: string
}

interface AutomationRow {
  id: string
  name: string
  description: string
  icon: string
  prompt_template: string
  variables: string
  project_scope: string
  usage_count: number
  created_at: string
  updated_at: string
}

interface Window {
  c4: {
    checkCLI: () => Promise<{ available: boolean; version: string }>
    listProjects: () => Promise<Array<{ project_path: string; session_count: number; latest: string }>>
    setCwd: (path: string) => Promise<string>
    renameSession: (id: string, title: string) => Promise<boolean>
    sendPrompt: (prompt: string, permissionMode?: string) => void
    newSession: () => void
    killProcess: () => void
    // Hook-based permission system
    resolvePermission: (requestId: string, decision: 'allow' | 'deny', persist: boolean, toolInputs?: Record<string, Record<string, unknown>>) => void
    setPermissionMode: (mode: string) => void
    onPermissionRequest: (cb: (req: PermissionRequest) => void) => () => void
    getCwd: () => Promise<string>
    listSessions: () => Promise<SessionInfo[]>
    switchSession: (sessionId: string) => Promise<SwitchSessionResult>
    pickDirectory: () => Promise<string | null>
    scanSessions: () => Promise<number>
    readFile: (filePath: string) => Promise<{ content: string | null; error: string | null }>
    openInEditor: (filePath: string) => Promise<void>

    // Attachments
    pickAttachments: () => Promise<Attachment[]>
    saveClipboardImage: (base64: string) => Promise<Attachment>

    // Pins
    pinSession: (id: string, color: string) => Promise<boolean>
    unpinSession: (id: string) => Promise<void>
    pinnedSessions: () => Promise<SessionInfo[]>
    pinCount: () => Promise<number>

    // Git
    gitStatus: () => Promise<GitStatus>
    gitBranches: () => Promise<GitBranches>
    gitSwitchBranch: (branch: string) => Promise<GitResult>
    gitCreateBranch: (name: string) => Promise<GitResult>
    gitStagedDiff: () => Promise<string>
    gitUnstagedDiff: () => Promise<string>
    gitCommit: (data: { message: string; files: string[] }) => Promise<GitResult>
    gitPush: () => Promise<GitResult>
    gitFileStatuses: () => Promise<GitFileStatus[]>
    onGitStatusUpdate: (cb: (status: GitStatus) => void) => () => void

    // Automations
    listAutomations: () => Promise<AutomationRow[]>
    getAutomation: (id: string) => Promise<AutomationRow | undefined>
    createAutomation: (data: {
      name: string; description: string; icon: string;
      prompt_template: string; variables: string; project_scope: string
    }) => Promise<string>
    updateAutomation: (id: string, updates: Record<string, unknown>) => Promise<void>
    deleteAutomation: (id: string) => Promise<void>
    incrementAutomationUsage: (id: string) => Promise<void>

    // Workspace Context
    listSkills: (projectPath: string) => Promise<SkillEntry[]>
    listReferences: (projectPath: string) => Promise<ReferenceEntry[]>
    pinReference: (projectPath: string, filePath: string) => Promise<void>
    unpinReference: (id: number) => Promise<void>
    writeFile: (filePath: string, content: string) => Promise<{ok: boolean; error?: string}>
    addCheckpoint: (projectPath: string, content: string) => Promise<string>

    // Always-Allow Rules
    listAlwaysAllowRules: () => Promise<string[]>
    removeAlwaysAllowRule: (rule: string) => Promise<void>
    clearAlwaysAllowRules: () => Promise<void>

    // Dashboard
    dashboardCostByProject: (days: number) => Promise<Array<{project_path: string; cost: number; sessions: number}>>
    dashboardTokensByProject: (days: number) => Promise<Array<{project_path: string; tokens: number; cost: number; sessions: number}>>
    dashboardTotalTokens: (days: number) => Promise<{tokens: number; cost: number; count: number}>
    dashboardTopByTokens: (limit: number) => Promise<SessionInfo[]>
    dashboardCostByModel: (days: number) => Promise<Array<{model: string; cost: number; sessions: number}>>
    dashboardActivity: () => Promise<Array<{day: string; sessions: number; cost: number}>>
    dashboardEfficiency: (days: number) => Promise<{avg_tokens: number; cache_rate: number; avg_cost: number}>
    dashboardTopExpensive: (limit: number) => Promise<SessionInfo[]>
    dashboardTotalCost: (days: number) => Promise<{total: number; count: number}>
    dashboardCheckpoints: (projectPath: string) => Promise<Array<{id: number; content_hash: string; content_length: number; timestamp: string}>>

    // Search
    searchSessions: (query: string) => Promise<Array<{sessionId: string; title: string; projectPath: string; snippet: string}>>
    backfillSearchIndex: () => Promise<number>
    backfillTokens: () => Promise<number>

    // Events
    onCCEvent: (cb: (event: unknown) => void) => () => void
    onProcessState: (cb: (state: string) => void) => () => void
    onSessionReset: (cb: (cwd?: string) => void) => () => void
    onSessionsUpdated: (cb: () => void) => () => void
    onActiveProcesses: (cb: (sessionIds: string[]) => void) => () => void
  }
}

interface SessionInfo {
  id: string
  title: string
  project_path: string
  project_path_encoded: string
  model: string | null
  status: string
  total_cost_usd: number
  pinned?: number
  pin_color?: string | null
  pin_order?: number
  created_at: string
  updated_at: string
}

interface SwitchSessionResult {
  messages: import('./types').Message[]
  sessionId: string
  cwd: string
  model?: string
}

interface PermissionRequest {
  requestId: string
  toolName: string
  toolInput: Record<string, unknown>
  toolUseId: string
}

interface Attachment {
  name: string
  path: string
  type: 'image' | 'file'
}

interface SkillEntry {
  name: string
  path: string
  source: string
}

interface ReferenceEntry {
  id: number
  file_path: string
  created_at: string
}
