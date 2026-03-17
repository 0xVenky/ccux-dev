import { useEffect } from 'react'
import { useConversationStore } from './stores/conversationStore'
import { useSessionStore } from './stores/sessionStore'
import { Sidebar } from './components/Sidebar/Sidebar'
import { ConversationPane } from './components/Conversation/ConversationPane'
import { ChromeBar } from './components/Conversation/ChromeBar'
import { InputArea } from './components/Conversation/InputArea'
import { StatusBar } from './components/StatusBar'
import { ArtifactPane } from './components/ArtifactPane/ArtifactPane'
import type { ProcessState } from './types'

export default function App() {
  const handleCCEvent = useConversationStore(s => s.handleCCEvent)
  const setProcessState = useConversationStore(s => s.setProcessState)
  const reset = useConversationStore(s => s.reset)
  const toggleSidebar = useSessionStore(s => s.toggleSidebar)

  // CC event listeners
  useEffect(() => {
    const unsubs = [
      window.c4.onCCEvent(handleCCEvent),
      window.c4.onProcessState((s) => setProcessState(s as ProcessState)),
      window.c4.onSessionReset(reset),
    ]
    return () => unsubs.forEach(fn => fn())
  }, [handleCCEvent, setProcessState, reset])

  // Cmd+B to toggle sidebar
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'b' && e.metaKey) {
        e.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [toggleSidebar])

  return (
    <div className="h-full flex bg-bg text-fg font-sans">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <ChromeBar />
        <ConversationPane />
        <InputArea />
        <StatusBar />
      </div>
      <ArtifactPane />
    </div>
  )
}
