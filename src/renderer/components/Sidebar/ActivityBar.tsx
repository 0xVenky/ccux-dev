import { useEffect } from 'react'
import { useProjectStore, type Project } from '../../stores/projectStore'

function ProjectIcon({ project, active, onClick }: { project: Project; active: boolean; onClick: () => void }) {
  const initials = project.name.slice(0, 2).toUpperCase()

  return (
    <button
      onClick={onClick}
      className={`
        w-9 h-9 rounded-lg flex items-center justify-center text-[11px] font-bold
        transition-all duration-150 relative group
        ${active
          ? 'bg-accent text-bg shadow-sm'
          : 'bg-surface-hover text-fg-muted hover:text-fg hover:bg-surface-active'
        }
      `}
      title={`${project.name} (${project.sessionCount} session${project.sessionCount !== 1 ? 's' : ''})`}
    >
      {initials}
      {/* Active indicator bar */}
      {active && (
        <div className="absolute left-[-8px] top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r bg-accent" />
      )}
    </button>
  )
}

export function ActivityBar() {
  const projects = useProjectStore(s => s.projects)
  const activeProject = useProjectStore(s => s.activeProject)
  const loadProjects = useProjectStore(s => s.loadProjects)
  const setActiveProject = useProjectStore(s => s.setActiveProject)

  useEffect(() => {
    loadProjects()
    const unsub = window.c4.onSessionsUpdated(() => loadProjects())
    return unsub
  }, [loadProjects])

  const handleAddProject = async () => {
    const dir = await window.c4.pickDirectory()
    if (dir) {
      await window.c4.setCwd(dir)
      window.c4.newSession()
    }
  }

  return (
    <div
      className="shrink-0 flex flex-col items-center w-[48px] pt-2 bg-bg-deep border-r border-border-muted overflow-hidden"
    >
      {/* All projects (only show when multiple) */}
      {projects.length > 1 && (
        <>
          <div className="px-1 pb-2">
            <button
              onClick={() => setActiveProject(null)}
              className={`
                w-9 h-9 rounded-lg flex items-center justify-center
                transition-all duration-150 relative
                ${activeProject === null
                  ? 'bg-accent text-bg shadow-sm'
                  : 'text-fg-dim hover:text-fg hover:bg-surface-hover'
                }
              `}
              title="All projects"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
              {activeProject === null && (
                <div className="absolute left-[-8px] top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r bg-accent" />
              )}
            </button>
          </div>
          <div className="w-6 h-px bg-border-muted mb-2" />
        </>
      )}

      {/* Project icons */}
      <div className="flex-1 overflow-y-auto px-1 space-y-1.5 scrollbar-none">
        {projects.map(p => (
          <ProjectIcon
            key={p.path}
            project={p}
            active={activeProject === p.path}
            onClick={() => setActiveProject(p.path)}
          />
        ))}
      </div>

      {/* Add project */}
      <div className="px-1 py-2">
        <button
          onClick={handleAddProject}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-fg-faint hover:text-fg-muted hover:bg-surface-hover transition-all duration-150"
          title="Add project folder"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
    </div>
  )
}
