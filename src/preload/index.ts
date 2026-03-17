import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('c4', {
  // Prompts
  sendPrompt: (prompt: string) => ipcRenderer.send('c4:send-prompt', prompt),
  newSession: () => ipcRenderer.send('c4:new-session'),
  killProcess: () => ipcRenderer.send('c4:kill-process'),

  // Sessions
  listSessions: () => ipcRenderer.invoke('c4:list-sessions'),
  switchSession: (sessionId: string) => ipcRenderer.invoke('c4:switch-session', sessionId),
  pickDirectory: () => ipcRenderer.invoke('c4:pick-directory'),
  scanSessions: () => ipcRenderer.invoke('c4:scan-sessions'),

  // File operations
  readFile: (filePath: string) => ipcRenderer.invoke('c4:read-file', filePath),
  openInEditor: (filePath: string) => ipcRenderer.invoke('c4:open-in-editor', filePath),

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

  onSessionReset: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('c4:session-reset', handler)
    return () => { ipcRenderer.removeListener('c4:session-reset', handler) }
  },

  onSessionsUpdated: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('c4:sessions-updated', handler)
    return () => { ipcRenderer.removeListener('c4:sessions-updated', handler) }
  },
})
