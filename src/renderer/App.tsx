import { useEffect, useRef, useState, useCallback } from 'react'
import { useConversationStore } from './stores/conversationStore'
import { useSessionStore } from './stores/sessionStore'
import { useDashboardStore } from './stores/dashboardStore'
import { useSettingsStore } from './stores/settingsStore'
import { useArtifactStore } from './stores/artifactStore'
import { ActivityBar } from './components/Sidebar/ActivityBar'
import { Sidebar } from './components/Sidebar/Sidebar'
import { ConversationPane } from './components/Conversation/ConversationPane'
import { ChromeBar } from './components/Conversation/ChromeBar'
import { InputArea } from './components/Conversation/InputArea'
import { PermissionCard } from './components/Conversation/PermissionCard'
import { StatusBar } from './components/StatusBar'
import { ArtifactPane } from './components/ArtifactPane/ArtifactPane'
import { CommitDialog } from './components/Git/CommitDialog'
import { AutomationDialog } from './components/Automations/AutomationDialog'
import { AutomationCreator } from './components/Automations/AutomationCreator'
import { Dashboard } from './components/Dashboard/Dashboard'
import { SettingsModal } from './components/Settings/SettingsModal'
import { ErrorBoundary } from './components/ErrorBoundary'
import type { ProcessState } from './types'

export default function App() {
  const handleCCEvent = useConversationStore(s => s.handleCCEvent)
  const setProcessState = useConversationStore(s => s.setProcessState)
  const reset = useConversationStore(s => s.reset)
  const messages = useConversationStore(s => s.messages)
  const toggleSidebar = useSessionStore(s => s.toggleSidebar)
  const dashboardOpen = useDashboardStore(s => s.isOpen)
  const openDashboard = useDashboardStore(s => s.open)
  const closeDashboard = useDashboardStore(s => s.close)
  const mode = useSettingsStore(s => s.mode)
  const openSettings = useSettingsStore(s => s.openSettings)
  const openArtifact = useArtifactStore(s => s.openArtifact)
  const closeArtifact = useArtifactStore(s => s.close)
  const isGuided = mode === 'guided'

  // CLI availability check on startup
  const [cliMissing, setCLIMissing] = useState(false)
  useEffect(() => {
    window.c4.checkCLI().then(result => {
      setCLIMissing(!result.available)
    })
  }, [])

  // Template prompt state for guided mode
  const [templateText, setTemplateText] = useState('')
  const handleTemplateSelect = useCallback((prompt: string) => {
    setTemplateText(prompt)
  }, [])
  const handleTemplateUsed = useCallback(() => {
    setTemplateText('')
  }, [])

  // Auto-open artifact pane in guided mode when file is created/edited
  const prevMsgCount = useRef(messages.length)
  useEffect(() => {
    if (!isGuided) { prevMsgCount.current = messages.length; return }
    if (messages.length <= prevMsgCount.current) { prevMsgCount.current = messages.length; return }

    // Check new messages for file write/edit tool_use blocks with results
    for (let i = prevMsgCount.current; i < messages.length; i++) {
      const msg = messages[i]
      if (msg.role !== 'assistant') continue
      for (const block of msg.blocks) {
        if (block.type !== 'tool_use') continue
        if (block.name !== 'Write' && block.name !== 'Edit') continue
        if (!block.result) continue
        const filePath = block.input.file_path as string
        if (!filePath) continue
        // Auto-open the file
        window.c4.readFile(filePath).then(result => {
          if (result.content) {
            const ext = filePath.split('.').pop()?.toLowerCase() || ''
            const langMap: Record<string, string> = {
              ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
              py: 'python', rs: 'rust', go: 'go', json: 'json', md: 'markdown',
              css: 'css', html: 'html', sh: 'bash',
            }
            openArtifact({
              path: filePath,
              content: result.content,
              language: langMap[ext] || 'text',
              type: 'code',
            })
          }
        })
        break // Only auto-open first file
      }
    }
    prevMsgCount.current = messages.length
  }, [messages, isGuided, openArtifact])

  // Close auto-opened artifact on new user message in guided mode
  const prevUserMsgCount = useRef(0)
  useEffect(() => {
    if (!isGuided) return
    const userMsgs = messages.filter(m => m.role === 'user').length
    if (userMsgs > prevUserMsgCount.current && prevUserMsgCount.current > 0) {
      closeArtifact()
    }
    prevUserMsgCount.current = userMsgs
  }, [messages, isGuided, closeArtifact])

  // Fetch initial cwd on mount
  const setCwd = useConversationStore(s => s.setCwd)
  useEffect(() => {
    window.c4.getCwd().then(cwd => {
      if (cwd && !useConversationStore.getState().cwd) {
        setCwd(cwd)
      }
    })
  }, [setCwd])

  // CC event listeners
  const setActiveProcessIds = useSessionStore(s => s.setActiveProcessIds)
  useEffect(() => {
    const unsubs = [
      window.c4.onCCEvent(handleCCEvent),
      window.c4.onProcessState((s) => setProcessState(s as ProcessState)),
      window.c4.onSessionReset((cwd?: string) => reset(cwd)),
      window.c4.onActiveProcesses((ids) => setActiveProcessIds(ids)),
      // Hook-based permissions: receive pending requests from the main process
      window.c4.onPermissionRequest((req) => {
        useConversationStore.getState().addPendingPermission(req)
      }),
    ]
    return () => unsubs.forEach(fn => fn())
  }, [handleCCEvent, setProcessState, reset, setActiveProcessIds])

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.metaKey) return
      switch (e.key) {
        case 'n':
          e.preventDefault()
          window.c4.newSession()
          break
        case 'b':
          e.preventDefault()
          toggleSidebar()
          break
        case 'd':
          e.preventDefault()
          if (useDashboardStore.getState().isOpen) closeDashboard()
          else openDashboard()
          break
        case ',':
          e.preventDefault()
          openSettings()
          break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [toggleSidebar, openDashboard, closeDashboard, openSettings])

  return (
    <ErrorBoundary name="app">
      <div className="h-full flex flex-col bg-bg text-fg font-sans">
        <ChromeBar />
        <div className="flex-1 flex min-h-0">
        <ErrorBoundary name="activity-bar">
          <ActivityBar />
        </ErrorBoundary>
        <ErrorBoundary name="sidebar">
          <Sidebar />
        </ErrorBoundary>
        <div className="flex-1 flex flex-col min-w-0">
          {cliMissing && (
            <div className="shrink-0 flex items-center gap-3 px-4 py-2.5 bg-error/10 border-b border-error/20">
              <span className="text-sm text-error font-medium">Claude Code CLI not found</span>
              <span className="text-xs text-fg-muted">
                Install it to get started:
              </span>
              <code className="text-xs font-mono bg-surface px-2 py-0.5 rounded text-fg">
                npm install -g @anthropic-ai/claude-code
              </code>
              <button
                onClick={() => window.c4.checkCLI().then(r => setCLIMissing(!r.available))}
                className="ml-auto text-xs px-2.5 py-1 rounded bg-error/15 text-error hover:bg-error/25 transition-colors"
              >
                Retry
              </button>
            </div>
          )}
          {dashboardOpen ? (
            <ErrorBoundary name="dashboard">
              <Dashboard />
            </ErrorBoundary>
          ) : (
            <ErrorBoundary name="conversation">
              <ConversationPane onTemplateSelect={handleTemplateSelect} />
              <PermissionCard />
              <InputArea
                externalText={templateText}
                onExternalTextUsed={handleTemplateUsed}
              />
            </ErrorBoundary>
          )}
          <StatusBar />
        </div>
        <ErrorBoundary name="artifact">
          <ArtifactPane />
        </ErrorBoundary>
        <CommitDialog />
        <AutomationDialog />
        <AutomationCreator />
        <SettingsModal />
      </div>
      </div>
    </ErrorBoundary>
  )
}
