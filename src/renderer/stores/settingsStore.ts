import { create } from 'zustand'
import { applyTheme, getTheme, defaultThemeId } from '../themes'

export type InterfaceMode = 'developer' | 'guided'

interface SettingsState {
  mode: InterfaceMode
  theme: string
  fontSize: number
  cliPath: string
  extraFlags: string
  soundEnabled: boolean
  settingsOpen: boolean

  setMode: (mode: InterfaceMode) => void
  setTheme: (id: string) => void
  setFontSize: (size: number) => void
  setCLIPath: (path: string) => void
  setExtraFlags: (flags: string) => void
  setSoundEnabled: (enabled: boolean) => void
  openSettings: () => void
  closeSettings: () => void
}

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(`ccux:${key}`)
    return v !== null ? JSON.parse(v) : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown): void {
  localStorage.setItem(`ccux:${key}`, JSON.stringify(value))
}

const initialThemeId = load<string>('theme', defaultThemeId)
// Apply theme immediately to avoid flash
applyTheme(getTheme(initialThemeId))

export const useSettingsStore = create<SettingsState>((set) => ({
  mode: load<InterfaceMode>('interfaceMode', 'developer'),
  theme: initialThemeId,
  fontSize: load<number>('fontSize', 14),
  cliPath: load<string>('cliPath', 'claude'),
  extraFlags: load<string>('extraFlags', ''),
  soundEnabled: load<boolean>('soundEnabled', true),
  settingsOpen: false,

  setMode: (mode) => { save('interfaceMode', mode); set({ mode }) },
  setTheme: (id) => { save('theme', id); applyTheme(getTheme(id)); set({ theme: id }) },
  setFontSize: (size) => { const s = Math.max(12, Math.min(16, size)); save('fontSize', s); set({ fontSize: s }) },
  setCLIPath: (path) => { save('cliPath', path); set({ cliPath: path }) },
  setExtraFlags: (flags) => { save('extraFlags', flags); set({ extraFlags: flags }) },
  setSoundEnabled: (enabled) => { save('soundEnabled', enabled); set({ soundEnabled: enabled }) },
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
}))
