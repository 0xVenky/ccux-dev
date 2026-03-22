import { useState, useEffect, useCallback } from 'react'
import { useAutomationStore, type Automation } from '../../stores/automationStore'
import { useConversationStore } from '../../stores/conversationStore'

export function AutomationDialog() {
  const pending = useAutomationStore(s => s.pendingAutomation)
  const variableValues = useAutomationStore(s => s.variableValues)
  const setVariableValue = useAutomationStore(s => s.setVariableValue)
  const cancelAutomation = useAutomationStore(s => s.cancelAutomation)
  const addUserMessage = useConversationStore(s => s.addUserMessage)

  const [resolving, setResolving] = useState(false)

  const manualVars = pending?.variables.filter(v => v.type !== 'auto_git_diff') || []
  const hasManualVars = manualVars.length > 0
  const allFilled = manualVars.every(v => (variableValues[v.name] || '').trim().length > 0)

  // Auto-execute if no manual variables needed
  useEffect(() => {
    if (!pending) return
    if (!hasManualVars) {
      executeAutomation(pending)
    }
  }, [pending])

  const executeAutomation = useCallback(async (automation: Automation) => {
    setResolving(true)
    let prompt = automation.promptTemplate

    // Resolve variables
    for (const v of automation.variables) {
      let value = variableValues[v.name] || ''

      if (v.type === 'auto_git_diff') {
        const diff = await window.c4.gitStagedDiff()
        const unstaged = await window.c4.gitUnstagedDiff()
        value = diff || unstaged || '(no changes detected)'
      }

      prompt = prompt.replace(new RegExp(`\\{\\{${v.name}\\}\\}`, 'g'), value)
    }

    // Increment usage
    await window.c4.incrementAutomationUsage(automation.id)
    useAutomationStore.getState().load()

    // Send to active CC session
    addUserMessage(prompt)
    window.c4.sendPrompt(prompt)

    setResolving(false)
    cancelAutomation()
  }, [variableValues, addUserMessage, cancelAutomation])

  const handleSubmit = () => {
    if (!pending || !allFilled) return
    executeAutomation(pending)
  }

  // Escape to cancel
  useEffect(() => {
    if (!pending || !hasManualVars) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cancelAutomation() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [pending, hasManualVars, cancelAutomation])

  if (!pending || !hasManualVars) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={cancelAutomation}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-lg" />
      <div
        className="relative w-[420px] rounded-2xl border border-border bg-surface shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <span className="text-base">{pending.icon}</span>
          <span className="text-sm font-medium text-fg">{pending.name}</span>
          <button onClick={cancelAutomation} className="ml-auto text-fg-dim hover:text-fg text-lg leading-none px-1">×</button>
        </div>

        {/* Variables */}
        <div className="px-4 py-3 space-y-3">
          {manualVars.map(v => (
            <div key={v.name}>
              <label className="text-xs text-fg-dim mb-1 block">{v.label}</label>
              {v.type === 'text' ? (
                <textarea
                  value={variableValues[v.name] || ''}
                  onChange={e => setVariableValue(v.name, e.target.value)}
                  placeholder={`Enter ${v.label.toLowerCase()}...`}
                  rows={3}
                  className="w-full resize-none bg-surface rounded-lg px-3 py-2 text-sm text-fg font-mono placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40 transition-shadow"
                  autoFocus={manualVars.indexOf(v) === 0}
                />
              ) : v.type === 'file_picker' ? (
                <input
                  value={variableValues[v.name] || ''}
                  onChange={e => setVariableValue(v.name, e.target.value)}
                  placeholder="path/to/file"
                  className="w-full bg-surface rounded-lg px-3 py-2 text-sm text-fg font-mono placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40 transition-shadow"
                  autoFocus={manualVars.indexOf(v) === 0}
                />
              ) : null}
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
          <button
            onClick={cancelAutomation}
            className="text-xs px-3 py-1.5 rounded border border-border text-fg-muted hover:bg-surface-hover transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!allFilled || resolving}
            className="text-xs px-3 py-1.5 rounded bg-accent text-bg font-medium disabled:opacity-40 hover:brightness-110 transition-all"
          >
            {resolving ? 'Running...' : 'Run'}
          </button>
        </div>
      </div>
    </div>
  )
}
