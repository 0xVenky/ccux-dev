import { useEffect } from 'react'
import { useSettingsStore } from '../../stores/settingsStore'
import type { InterfaceMode } from '../../stores/settingsStore'
import { themes } from '../../themes'

function ModeToggle() {
  const mode = useSettingsStore(s => s.mode)
  const setMode = useSettingsStore(s => s.setMode)

  return (
    <div className="flex gap-2">
      {(['developer', 'guided'] as InterfaceMode[]).map(m => (
        <button
          key={m}
          onClick={() => setMode(m)}
          className={`flex-1 px-3 py-2 rounded-lg text-sm transition-colors ${
            mode === m
              ? 'bg-accent/15 text-accent border border-accent/30'
              : 'bg-surface text-fg-muted border border-surface-active hover:bg-surface-hover'
          }`}
        >
          {m === 'developer' ? 'Developer' : 'Guided'}
        </button>
      ))}
    </div>
  )
}

function ThemePicker() {
  const current = useSettingsStore(s => s.theme)
  const setTheme = useSettingsStore(s => s.setTheme)

  return (
    <div className="grid grid-cols-5 gap-2">
      {themes.map(t => (
        <button
          key={t.id}
          onClick={() => setTheme(t.id)}
          className={`group relative flex flex-col items-center gap-1.5 p-2 rounded-lg transition-colors ${
            current === t.id
              ? 'ring-2 ring-accent bg-surface-active'
              : 'hover:bg-surface-hover'
          }`}
          title={t.description}
        >
          {/* Color swatch preview */}
          <div
            className="w-full h-7 rounded-md flex overflow-hidden border border-white/10"
          >
            <div className="flex-1" style={{ backgroundColor: t.colors['bg'] }} />
            <div className="flex-1" style={{ backgroundColor: t.colors['surface'] }} />
            <div className="flex-1" style={{ backgroundColor: t.colors['accent'] }} />
          </div>
          <span className="text-[10px] text-fg-muted leading-tight truncate w-full text-center">
            {t.name}
          </span>
        </button>
      ))}
    </div>
  )
}

function FontSizeSlider() {
  const fontSize = useSettingsStore(s => s.fontSize)
  const setFontSize = useSettingsStore(s => s.setFontSize)

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-fg-dim w-6">{fontSize}</span>
      <input
        type="range"
        min={12}
        max={16}
        value={fontSize}
        onChange={e => setFontSize(Number(e.target.value))}
        className="flex-1 accent-accent"
      />
      <span className="text-xs text-fg-dim">px</span>
    </div>
  )
}

export function SettingsModal() {
  const isOpen = useSettingsStore(s => s.settingsOpen)
  const close = useSettingsStore(s => s.closeSettings)
  const cliPath = useSettingsStore(s => s.cliPath)
  const setCLIPath = useSettingsStore(s => s.setCLIPath)
  const extraFlags = useSettingsStore(s => s.extraFlags)
  const setExtraFlags = useSettingsStore(s => s.setExtraFlags)
  const soundEnabled = useSettingsStore(s => s.soundEnabled)
  const setSoundEnabled = useSettingsStore(s => s.setSoundEnabled)

  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, close])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={close}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-lg" />
      <div
        className="relative w-[480px] max-h-[80vh] overflow-y-auto rounded-2xl border border-surface-active bg-surface"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-surface-active">
          <h2 className="text-base font-semibold text-fg">Settings</h2>
          <button
            onClick={close}
            className="text-fg-dim hover:text-fg transition-colors w-7 h-7 flex items-center justify-center rounded-lg hover:bg-surface-hover"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">
          {/* Interface */}
          <section>
            <h3 className="text-[13px] text-fg-dim uppercase tracking-wide mb-3">Interface</h3>
            <div className="space-y-3">
              <div>
                <label className="text-sm text-fg-muted mb-1.5 block">Mode</label>
                <ModeToggle />
                <p className="text-[11px] text-fg-dim mt-1.5">
                  Guided mode shows friendly progress cards and hides technical details.
                </p>
              </div>
            </div>
          </section>

          {/* Appearance */}
          <section>
            <h3 className="text-[13px] text-fg-dim uppercase tracking-wide mb-3">Appearance</h3>
            <div className="space-y-3">
              <div>
                <label className="text-sm text-fg-muted mb-1.5 block">Theme</label>
                <ThemePicker />
              </div>
              <div>
                <label className="text-sm text-fg-muted mb-1.5 block">Font Size</label>
                <FontSizeSlider />
              </div>
            </div>
          </section>

          {/* Notifications */}
          <section>
            <h3 className="text-[13px] text-fg-dim uppercase tracking-wide mb-3">Notifications</h3>
            <div className="flex items-center justify-between py-1.5">
              <div>
                <label className="text-sm text-fg-muted block">Permission sound</label>
                <p className="text-[11px] text-fg-dim mt-0.5">Play a chime when a tool needs approval</p>
              </div>
              <button
                onClick={() => setSoundEnabled(!soundEnabled)}
                className={`relative w-9 h-5 rounded-full transition-colors ${
                  soundEnabled ? 'bg-accent' : 'bg-surface-active'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                    soundEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Claude Code */}
          <section>
            <h3 className="text-[13px] text-fg-dim uppercase tracking-wide mb-3">Claude Code</h3>
            <div className="space-y-3">
              <div>
                <label className="text-sm text-fg-muted mb-1.5 block">CLI Path</label>
                <input
                  type="text"
                  value={cliPath}
                  onChange={e => setCLIPath(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface border border-surface-active text-sm text-fg font-mono outline-none focus:ring-1 focus:ring-accent/40"
                  placeholder="claude"
                />
              </div>
              <div>
                <label className="text-sm text-fg-muted mb-1.5 block">Extra Flags</label>
                <input
                  type="text"
                  value={extraFlags}
                  onChange={e => setExtraFlags(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-surface border border-surface-active text-sm text-fg font-mono outline-none focus:ring-1 focus:ring-accent/40"
                  placeholder="--model opus-4 --max-tokens 8192"
                />
              </div>
            </div>
          </section>

          {/* Keyboard Shortcuts */}
          <section>
            <h3 className="text-[13px] text-fg-dim uppercase tracking-wide mb-3">Keyboard Shortcuts</h3>
            <div className="space-y-1.5 text-sm">
              {[
                ['New session', '\u2318 N'],
                ['Send message', 'Enter'],
                ['Toggle sidebar', '\u2318 B'],
                ['Toggle dashboard', '\u2318 D'],
                ['Settings', '\u2318 ,'],
                ['Stop streaming', 'Esc'],
                ['Close artifact', 'Esc'],
                ['Cycle permission mode', 'Shift+Tab'],
              ].map(([action, keys]) => (
                <div key={action} className="flex justify-between py-1.5 px-2 rounded hover:bg-surface-hover">
                  <span className="text-fg-muted">{action}</span>
                  <kbd className="text-fg-dim font-mono text-xs bg-surface-active px-2 py-0.5 rounded">{keys}</kbd>
                </div>
              ))}
            </div>
          </section>

          {/* About */}
          <section>
            <h3 className="text-[13px] text-fg-dim uppercase tracking-wide mb-3">About</h3>
            <div className="text-sm text-fg-dim space-y-1">
              <p>CCUX v0.1.0</p>
              <p className="text-fg-faint">ccux.dev</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
