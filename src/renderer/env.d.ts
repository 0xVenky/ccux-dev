interface Window {
  c4: {
    sendPrompt: (prompt: string) => void
    newSession: () => void
    killProcess: () => void
    listSessions: () => Promise<SessionInfo[]>
    switchSession: (sessionId: string) => Promise<SwitchSessionResult>
    pickDirectory: () => Promise<string | null>
    scanSessions: () => Promise<number>
    readFile: (filePath: string) => Promise<{ content: string | null; error: string | null }>
    openInEditor: (filePath: string) => Promise<void>
    onCCEvent: (cb: (event: unknown) => void) => () => void
    onProcessState: (cb: (state: string) => void) => () => void
    onSessionReset: (cb: () => void) => () => void
    onSessionsUpdated: (cb: () => void) => () => void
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
  created_at: string
  updated_at: string
}

interface SwitchSessionResult {
  messages: import('./types').Message[]
  sessionId: string
  cwd: string
  model?: string
}
