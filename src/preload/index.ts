import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('c4', {
  // CLI check
  checkCLI: () => ipcRenderer.invoke('c4:check-cli'),

  // Prompts
  sendPrompt: (prompt: string, permissionMode?: string) => ipcRenderer.send('c4:send-prompt', prompt, permissionMode),
  newSession: () => ipcRenderer.send('c4:new-session'),
  killProcess: () => ipcRenderer.send('c4:kill-process'),
  // Hook-based permission system
  resolvePermission: (requestId: string, decision: 'allow' | 'deny', persist: boolean, toolInputs?: Record<string, Record<string, unknown>>) =>
    ipcRenderer.send('c4:resolve-permission', requestId, decision, persist, toolInputs),
  setPermissionMode: (mode: string) => ipcRenderer.send('c4:set-permission-mode', mode),
  onPermissionRequest: (cb: (req: { requestId: string; toolName: string; toolInput: Record<string, unknown>; toolUseId: string }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, req: { requestId: string; toolName: string; toolInput: Record<string, unknown>; toolUseId: string }) => cb(req)
    ipcRenderer.on('c4:permission-request', handler)
    return () => { ipcRenderer.removeListener('c4:permission-request', handler) }
  },

  // Projects
  listProjects: () => ipcRenderer.invoke('c4:list-projects'),
  setCwd: (path: string) => ipcRenderer.invoke('c4:set-cwd', path),
  renameSession: (id: string, title: string) => ipcRenderer.invoke('c4:rename-session', id, title),

  // Sessions
  getCwd: () => ipcRenderer.invoke('c4:get-cwd'),
  listSessions: () => ipcRenderer.invoke('c4:list-sessions'),
  switchSession: (sessionId: string) => ipcRenderer.invoke('c4:switch-session', sessionId),
  pickDirectory: () => ipcRenderer.invoke('c4:pick-directory'),
  scanSessions: () => ipcRenderer.invoke('c4:scan-sessions'),

  // File operations
  readFile: (filePath: string) => ipcRenderer.invoke('c4:read-file', filePath),
  openInEditor: (filePath: string) => ipcRenderer.invoke('c4:open-in-editor', filePath),

  // Attachments
  pickAttachments: () => ipcRenderer.invoke('c4:pick-attachments'),
  saveClipboardImage: (base64: string) => ipcRenderer.invoke('c4:save-clipboard-image', base64),

  // Pins
  pinSession: (id: string, color: string) => ipcRenderer.invoke('c4:pin-session', id, color),
  unpinSession: (id: string) => ipcRenderer.invoke('c4:unpin-session', id),
  pinnedSessions: () => ipcRenderer.invoke('c4:pinned-sessions'),
  pinCount: () => ipcRenderer.invoke('c4:pin-count'),

  // Git
  gitStatus: () => ipcRenderer.invoke('c4:git-status'),
  gitBranches: () => ipcRenderer.invoke('c4:git-branches'),
  gitSwitchBranch: (branch: string) => ipcRenderer.invoke('c4:git-switch-branch', branch),
  gitCreateBranch: (name: string) => ipcRenderer.invoke('c4:git-create-branch', name),
  gitStagedDiff: () => ipcRenderer.invoke('c4:git-staged-diff'),
  gitUnstagedDiff: () => ipcRenderer.invoke('c4:git-unstaged-diff'),
  gitCommit: (data: { message: string; files: string[] }) => ipcRenderer.invoke('c4:git-commit', data),
  gitPush: () => ipcRenderer.invoke('c4:git-push'),
  gitFileStatuses: () => ipcRenderer.invoke('c4:git-file-statuses'),
  onGitStatusUpdate: (cb: (status: unknown) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, status: unknown) => cb(status)
    ipcRenderer.on('c4:git-status-update', handler)
    return () => { ipcRenderer.removeListener('c4:git-status-update', handler) }
  },

  // Automations
  listAutomations: () => ipcRenderer.invoke('c4:list-automations'),
  getAutomation: (id: string) => ipcRenderer.invoke('c4:get-automation', id),
  createAutomation: (data: {
    name: string; description: string; icon: string;
    prompt_template: string; variables: string; project_scope: string
  }) => ipcRenderer.invoke('c4:create-automation', data),
  updateAutomation: (id: string, updates: Record<string, unknown>) => ipcRenderer.invoke('c4:update-automation', id, updates),
  deleteAutomation: (id: string) => ipcRenderer.invoke('c4:delete-automation', id),
  incrementAutomationUsage: (id: string) => ipcRenderer.invoke('c4:increment-automation-usage', id),

  // Workspace Context
  listSkills: (projectPath: string) => ipcRenderer.invoke('c4:list-skills', projectPath),
  listReferences: (projectPath: string) => ipcRenderer.invoke('c4:list-references', projectPath),
  pinReference: (projectPath: string, filePath: string) => ipcRenderer.invoke('c4:pin-reference', projectPath, filePath),
  unpinReference: (id: number) => ipcRenderer.invoke('c4:unpin-reference', id),
  writeFile: (filePath: string, content: string) => ipcRenderer.invoke('c4:write-file', filePath, content),
  addCheckpoint: (projectPath: string, content: string) => ipcRenderer.invoke('c4:add-checkpoint', projectPath, content),

  // Dashboard
  dashboardCostByProject: (days: number) => ipcRenderer.invoke('c4:dashboard-cost-by-project', days),
  dashboardTokensByProject: (days: number) => ipcRenderer.invoke('c4:dashboard-tokens-by-project', days),
  dashboardTotalTokens: (days: number) => ipcRenderer.invoke('c4:dashboard-total-tokens', days),
  dashboardTopByTokens: (limit: number) => ipcRenderer.invoke('c4:dashboard-top-by-tokens', limit),
  dashboardCostByModel: (days: number) => ipcRenderer.invoke('c4:dashboard-cost-by-model', days),
  dashboardActivity: () => ipcRenderer.invoke('c4:dashboard-activity'),
  dashboardEfficiency: (days: number) => ipcRenderer.invoke('c4:dashboard-efficiency', days),
  dashboardTopExpensive: (limit: number) => ipcRenderer.invoke('c4:dashboard-top-expensive', limit),
  dashboardTotalCost: (days: number) => ipcRenderer.invoke('c4:dashboard-total-cost', days),
  dashboardCheckpoints: (projectPath: string) => ipcRenderer.invoke('c4:dashboard-checkpoints', projectPath),

  // Always-Allow Rules
  listAlwaysAllowRules: () => ipcRenderer.invoke('c4:list-always-allow-rules'),
  removeAlwaysAllowRule: (rule: string) => ipcRenderer.invoke('c4:remove-always-allow-rule', rule),
  clearAlwaysAllowRules: () => ipcRenderer.invoke('c4:clear-always-allow-rules'),

  // Search
  searchSessions: (query: string) => ipcRenderer.invoke('c4:search-sessions', query),
  backfillSearchIndex: () => ipcRenderer.invoke('c4:backfill-search-index'),
  backfillTokens: () => ipcRenderer.invoke('c4:backfill-tokens'),

  // Events
  onCCEvent: (cb: (event: unknown) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data)
    ipcRenderer.on('c4:cc-event', handler)
    return () => { ipcRenderer.removeListener('c4:cc-event', handler) }
  },

  onProcessState: (cb: (state: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, state: string) => cb(state)
    ipcRenderer.on('c4:process-state', handler)
    return () => { ipcRenderer.removeListener('c4:process-state', handler) }
  },

  onSessionReset: (cb: (cwd?: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, cwd?: string) => cb(cwd)
    ipcRenderer.on('c4:session-reset', handler)
    return () => { ipcRenderer.removeListener('c4:session-reset', handler) }
  },

  onSessionsUpdated: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('c4:sessions-updated', handler)
    return () => { ipcRenderer.removeListener('c4:sessions-updated', handler) }
  },

  onActiveProcesses: (cb: (sessionIds: string[]) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ids: string[]) => cb(ids)
    ipcRenderer.on('c4:active-processes', handler)
    return () => { ipcRenderer.removeListener('c4:active-processes', handler) }
  },
})
