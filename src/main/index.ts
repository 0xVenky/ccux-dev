import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { homedir } from 'os'
import { readFile } from 'fs/promises'
import { spawn } from 'child_process'
import { CCProcess } from './cc-process'
import { SessionDB } from './session-db'
import { scanSessions, encodeProjectPath } from './session-scanner'
import { loadConversation } from './session-loader'

let mainWindow: BrowserWindow | null = null
let db: SessionDB
let activeSessionId: string | null = null
let activeProc: CCProcess | null = null
let currentCwd: string = process.cwd()
let lastPrompt: string | null = null
const bgProcs = new Map<string, CCProcess>()

function send(channel: string, ...args: unknown[]): void {
  mainWindow?.webContents.send(channel, ...args)
}

function wireProcess(proc: CCProcess): void {
  proc.on('cc-event', (event: unknown) => {
    const ev = event as Record<string, unknown>

    // Capture session ID from system event
    if (ev.type === 'system' && typeof ev.session_id === 'string') {
      const sid = ev.session_id
      proc.sessionId = sid
      if (proc === activeProc) {
        activeSessionId = sid
        // Upsert into DB
        db.upsertSession({
          id: sid,
          title: lastPrompt?.slice(0, 60) || 'New session',
          project_path: currentCwd,
          project_path_encoded: encodeProjectPath(currentCwd),
          model: (ev.model as string) || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        send('c4:sessions-updated')
      }
    }

    // Forward events only from active process
    if (proc === activeProc) {
      send('c4:cc-event', event)
    }

    // Update cost for any session that completes
    if (ev.type === 'result' && proc.sessionId) {
      db.updateCost(proc.sessionId, ev.total_cost_usd as number)
      send('c4:sessions-updated')
      // Clean up background process
      if (proc !== activeProc) {
        bgProcs.delete(proc.sessionId)
      }
    }
  })

  proc.on('state-change', (state: string) => {
    if (proc === activeProc) {
      send('c4:process-state', state)
    }
  })
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 700,
    minHeight: 400,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#0c0c0c',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ── IPC: Prompts ──

ipcMain.on('c4:send-prompt', (_e, prompt: string) => {
  lastPrompt = prompt
  if (!activeProc || activeProc.state === 'idle' || activeProc.state === 'error') {
    activeProc = new CCProcess()
    wireProcess(activeProc)
  }
  activeProc.sendPrompt(prompt, activeSessionId, currentCwd)
})

ipcMain.on('c4:kill-process', () => {
  activeProc?.kill()
})

// ── IPC: Sessions ──

ipcMain.handle('c4:list-sessions', () => {
  return db.listSessions()
})

ipcMain.handle('c4:switch-session', (_e, sessionId: string) => {
  // Move active proc to background if still streaming
  if (activeProc && activeProc.state === 'streaming' && activeProc.sessionId) {
    bgProcs.set(activeProc.sessionId, activeProc)
  }

  activeSessionId = sessionId

  // Restore background proc if exists
  if (bgProcs.has(sessionId)) {
    activeProc = bgProcs.get(sessionId)!
    bgProcs.delete(sessionId)
  } else {
    activeProc = null
  }

  // Load conversation from disk
  const session = db.getSession(sessionId)
  if (!session) return { messages: [], sessionId, cwd: currentCwd }

  currentCwd = session.project_path || currentCwd
  const messages = loadConversation(sessionId, session.project_path_encoded)

  return {
    messages,
    sessionId,
    cwd: session.project_path,
    model: session.model,
  }
})

ipcMain.on('c4:new-session', () => {
  // Move active proc to background if streaming
  if (activeProc && activeProc.state === 'streaming' && activeProc.sessionId) {
    bgProcs.set(activeProc.sessionId, activeProc)
  }

  activeSessionId = null
  activeProc = null
  send('c4:session-reset')
  send('c4:process-state', 'idle')
})

ipcMain.handle('c4:pick-directory', async () => {
  if (!mainWindow) return null
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    defaultPath: currentCwd || homedir(),
    title: 'Select Project Directory',
  })
  if (result.canceled || result.filePaths.length === 0) return null
  currentCwd = result.filePaths[0]
  return currentCwd
})

ipcMain.handle('c4:scan-sessions', () => {
  const added = scanSessions(db)
  return added
})

// ── IPC: File operations ──

ipcMain.handle('c4:read-file', async (_e, filePath: string) => {
  try {
    const content = await readFile(filePath, 'utf-8')
    return { content, error: null }
  } catch (err) {
    return { content: null, error: (err as Error).message }
  }
})

ipcMain.handle('c4:open-in-editor', (_e, filePath: string) => {
  const editor = process.env.EDITOR || 'code'
  spawn(editor, [filePath], { detached: true, stdio: 'ignore' }).unref()
})

// ── App lifecycle ──

app.whenReady().then(() => {
  db = new SessionDB()
  scanSessions(db)
  createWindow()
})

app.on('window-all-closed', () => {
  activeProc?.kill()
  for (const p of bgProcs.values()) p.kill()
  bgProcs.clear()
  db?.close()
  app.quit()
})
