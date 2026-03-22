import { useState, useEffect } from 'react'
import { useConversationStore } from '../../stores/conversationStore'
import { useArtifactStore } from '../../stores/artifactStore'

const ICONS = ['✦', '◆', '▲', '◉', '⬡']
const COLORS = ['var(--color-tool-read)', 'var(--color-tool-bash)', 'var(--color-tool-write)', 'var(--color-accent)', 'var(--color-tool-edit)']

function SkillItem({ skill, index, onClick }: { skill: SkillEntry; index: number; onClick: () => void }) {
  const icon = ICONS[index % ICONS.length]
  const color = COLORS[index % COLORS.length]

  return (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer flex items-center gap-2 group"
      title={skill.path}
    >
      <span className="text-sm shrink-0" style={{ color }}>{icon}</span>
      <span className="text-[13px] text-fg-muted group-hover:text-fg truncate">{skill.name}</span>
      <span className="text-[9px] text-fg-faint shrink-0">{skill.source}</span>
    </button>
  )
}

export function SkillsList() {
  const cwd = useConversationStore(s => s.cwd)
  const openArtifact = useArtifactStore(s => s.openArtifact)
  const [skills, setSkills] = useState<SkillEntry[]>([])
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    if (!cwd) {
      setSkills([])
      return
    }
    window.c4.listSkills(cwd).then(setSkills).catch(() => setSkills([]))
  }, [cwd])

  const handleClick = async (skill: SkillEntry) => {
    try {
      const result = await window.c4.readFile(skill.path)
      openArtifact({
        path: skill.path,
        content: result.content || '',
        language: 'markdown',
        type: 'code',
      })
    } catch {
      // ignore read errors
    }
  }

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
          Skills
          {skills.length > 0 && (
            <span className="ml-1 text-[10px] text-fg-dim">{skills.length}</span>
          )}
        </button>
      </div>
      {!collapsed && (
        <div className="space-y-0.5">
          {skills.length === 0 ? (
            <p className="px-3 py-1.5 text-[12px] text-fg-dim">No skills found</p>
          ) : (
            skills.map((skill, i) => (
              <SkillItem
                key={skill.path}
                skill={skill}
                index={i}
                onClick={() => handleClick(skill)}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}
