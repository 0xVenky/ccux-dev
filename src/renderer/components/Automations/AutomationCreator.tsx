import { useState, useEffect } from 'react'
import { useAutomationStore, type AutomationVariable } from '../../stores/automationStore'

const VAR_TYPES: { value: AutomationVariable['type']; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'file_picker', label: 'File Picker' },
  { value: 'auto_git_diff', label: 'Auto Git Diff' },
]

export function AutomationCreator() {
  const isOpen = useAutomationStore(s => s.creatorOpen)
  const close = useAutomationStore(s => s.closeCreator)
  const loadAutomations = useAutomationStore(s => s.load)

  const [name, setName] = useState('')
  const [icon, setIcon] = useState('⚡')
  const [description, setDescription] = useState('')
  const [promptTemplate, setPromptTemplate] = useState('')
  const [variables, setVariables] = useState<AutomationVariable[]>([])
  const [scope, setScope] = useState<'global' | 'project'>('global')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setName('')
      setIcon('⚡')
      setDescription('')
      setPromptTemplate('')
      setVariables([])
      setScope('global')
    }
  }, [isOpen])

  // Escape to close
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, close])

  const addVariable = () => {
    setVariables([...variables, { name: '', label: '', type: 'text' }])
  }

  const updateVariable = (index: number, field: keyof AutomationVariable, value: string) => {
    setVariables(vars => vars.map((v, i) =>
      i === index ? { ...v, [field]: value } : v
    ))
  }

  const removeVariable = (index: number) => {
    setVariables(vars => vars.filter((_, i) => i !== index))
  }

  const handleSave = async () => {
    if (!name.trim() || !promptTemplate.trim()) return
    setSaving(true)
    await window.c4.createAutomation({
      name: name.trim(),
      description: description.trim(),
      icon: icon || '⚡',
      prompt_template: promptTemplate,
      variables: JSON.stringify(variables.filter(v => v.name.trim())),
      project_scope: scope,
    })
    await loadAutomations()
    setSaving(false)
    close()
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={close}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-lg" />
      <div
        className="relative w-[520px] max-h-[85vh] flex flex-col rounded-2xl border border-border bg-surface shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <span className="text-sm font-medium text-fg">New Automation</span>
          <button onClick={close} className="ml-auto text-fg-dim hover:text-fg text-lg leading-none px-1">×</button>
        </div>

        {/* Form */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {/* Name + Icon row */}
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="text-xs text-fg-dim mb-1 block">Name</label>
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="My Automation"
                className="w-full bg-surface rounded-lg px-3 py-2 text-sm text-fg placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40"
                autoFocus
              />
            </div>
            <div className="w-16">
              <label className="text-xs text-fg-dim mb-1 block">Icon</label>
              <input
                value={icon}
                onChange={e => setIcon(e.target.value)}
                className="w-full bg-surface rounded-lg px-3 py-2 text-sm text-fg text-center outline-none focus:ring-1 focus:ring-accent/40"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="text-xs text-fg-dim mb-1 block">Description</label>
            <input
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="What this automation does"
              className="w-full bg-surface rounded-lg px-3 py-2 text-sm text-fg placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40"
            />
          </div>

          {/* Prompt template */}
          <div>
            <label className="text-xs text-fg-dim mb-1 block">
              Prompt Template
              <span className="text-fg-faint ml-1">{'(use {{variable_name}} for placeholders)'}</span>
            </label>
            <textarea
              value={promptTemplate}
              onChange={e => setPromptTemplate(e.target.value)}
              placeholder={'Review {{file_path}} for potential issues...'}
              rows={5}
              className="w-full resize-none bg-surface rounded-lg px-3 py-2 text-sm text-fg font-mono placeholder-fg-dim outline-none focus:ring-1 focus:ring-accent/40"
            />
          </div>

          {/* Variables */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-fg-dim">Variables</label>
              <button
                onClick={addVariable}
                className="text-[11px] text-accent hover:text-accent/80 transition-colors"
              >
                + Add variable
              </button>
            </div>
            {variables.length === 0 ? (
              <div className="text-xs text-fg-faint py-2">No variables defined</div>
            ) : (
              <div className="space-y-2">
                {variables.map((v, i) => (
                  <div key={i} className="flex items-center gap-2 bg-surface rounded-lg p-2">
                    <input
                      value={v.name}
                      onChange={e => updateVariable(i, 'name', e.target.value)}
                      placeholder="name"
                      className="flex-1 bg-transparent text-xs font-mono text-fg outline-none placeholder-fg-dim"
                    />
                    <input
                      value={v.label}
                      onChange={e => updateVariable(i, 'label', e.target.value)}
                      placeholder="Label"
                      className="flex-1 bg-transparent text-xs text-fg outline-none placeholder-fg-dim"
                    />
                    <select
                      value={v.type}
                      onChange={e => updateVariable(i, 'type', e.target.value)}
                      className="bg-surface-hover text-xs text-fg rounded px-1.5 py-0.5 outline-none"
                    >
                      {VAR_TYPES.map(t => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                    <button
                      onClick={() => removeVariable(i)}
                      className="text-fg-dim hover:text-error text-sm px-1 transition-colors"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Scope */}
          <div>
            <label className="text-xs text-fg-dim mb-1 block">Scope</label>
            <div className="flex gap-3">
              {(['global', 'project'] as const).map(s => (
                <label key={s} className="flex items-center gap-1.5 text-xs text-fg-muted cursor-pointer">
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === s}
                    onChange={() => setScope(s)}
                    className="accent-accent"
                  />
                  {s === 'global' ? 'Global' : 'Current Project'}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
          <button
            onClick={close}
            className="text-xs px-3 py-1.5 rounded border border-border text-fg-muted hover:bg-surface-hover transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!name.trim() || !promptTemplate.trim() || saving}
            className="text-xs px-3 py-1.5 rounded bg-accent text-bg font-medium disabled:opacity-40 hover:brightness-110 transition-all"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
