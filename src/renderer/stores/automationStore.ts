import { create } from 'zustand'

export interface AutomationVariable {
  name: string
  label: string
  type: 'text' | 'file_picker' | 'auto_git_diff'
}

export interface Automation {
  id: string
  name: string
  description: string
  icon: string
  promptTemplate: string
  variables: AutomationVariable[]
  projectScope: string
  usageCount: number
}

interface AutomationState {
  automations: Automation[]
  creatorOpen: boolean
  // Variable input dialog
  pendingAutomation: Automation | null
  variableValues: Record<string, string>

  load: () => Promise<void>
  openCreator: () => void
  closeCreator: () => void
  startAutomation: (automation: Automation) => void
  cancelAutomation: () => void
  setVariableValue: (name: string, value: string) => void
}

function toAutomation(row: AutomationRow): Automation {
  let vars: AutomationVariable[] = []
  try { vars = JSON.parse(row.variables) } catch { /* noop */ }
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    icon: row.icon,
    promptTemplate: row.prompt_template,
    variables: vars,
    projectScope: row.project_scope,
    usageCount: row.usage_count,
  }
}

export const useAutomationStore = create<AutomationState>((set) => ({
  automations: [],
  creatorOpen: false,
  pendingAutomation: null,
  variableValues: {},

  load: async () => {
    const rows = await window.c4.listAutomations()
    set({ automations: rows.map(toAutomation) })
  },

  openCreator: () => set({ creatorOpen: true }),
  closeCreator: () => set({ creatorOpen: false }),

  startAutomation: (automation) => {
    const manualVars = automation.variables.filter(v => v.type !== 'auto_git_diff')
    if (manualVars.length === 0) {
      // No manual variables needed — resolve auto variables and execute immediately
      set({ pendingAutomation: automation, variableValues: {} })
    } else {
      set({ pendingAutomation: automation, variableValues: {} })
    }
  },

  cancelAutomation: () => set({ pendingAutomation: null, variableValues: {} }),

  setVariableValue: (name, value) => set(s => ({
    variableValues: { ...s.variableValues, [name]: value }
  })),
}))
