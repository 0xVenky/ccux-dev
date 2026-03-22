import { useState } from 'react'
import { useAutomationStore, type Automation } from '../../stores/automationStore'

function AutomationItem({ automation, onClick }: { automation: Automation; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer flex items-center gap-2 group"
      title={automation.description}
    >
      <span className="text-sm shrink-0">{automation.icon}</span>
      <span className="text-[13px] text-fg-muted group-hover:text-fg truncate">{automation.name}</span>
      {automation.usageCount > 0 && (
        <span className="ml-auto text-[10px] text-fg-faint shrink-0">{automation.usageCount}</span>
      )}
    </button>
  )
}

export function AutomationList() {
  const automations = useAutomationStore(s => s.automations)
  const startAutomation = useAutomationStore(s => s.startAutomation)
  const openCreator = useAutomationStore(s => s.openCreator)
  const [collapsed, setCollapsed] = useState(false)

  return (
    <div>
      <div className="flex items-center justify-between px-3 pt-4 pb-1">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-fg-faint select-none hover:text-fg-dim transition-colors"
        >
          <svg
            className={`w-3 h-3 transition-transform ${collapsed ? '' : 'rotate-90'}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          Automations
        </button>
        <button
          onClick={openCreator}
          className="text-fg-dim hover:text-fg text-sm leading-none px-1 transition-colors"
          title="Create automation"
        >
          +
        </button>
      </div>
      {!collapsed && (
        <div className="space-y-0.5">
          {automations.map(a => (
            <AutomationItem
              key={a.id}
              automation={a}
              onClick={() => startAutomation(a)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
