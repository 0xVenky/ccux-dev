import { create } from 'zustand'
import { useSessionStore } from './sessionStore'
import { useConversationStore } from './conversationStore'

export interface Project {
  path: string
  name: string
  sessionCount: number
  latest: string
}

interface ProjectState {
  projects: Project[]
  activeProject: string | null // project path, or null = "All"

  loadProjects: () => Promise<void>
  setActiveProject: (path: string | null) => Promise<void>
}

function projectName(path: string): string {
  return path.split('/').filter(Boolean).pop() || path
}

export const useProjectStore = create<ProjectState>((set) => ({
  projects: [],
  activeProject: null,

  loadProjects: async () => {
    const rows = await window.c4.listProjects()
    const projects: Project[] = rows.map(r => ({
      path: r.project_path,
      name: projectName(r.project_path),
      sessionCount: r.session_count,
      latest: r.latest,
    }))
    set({ projects })
  },

  setActiveProject: async (path: string | null) => {
    set({ activeProject: path })
    if (!path) return

    await window.c4.setCwd(path)

    // If current conversation already belongs to this project, do nothing
    const currentCwd = useConversationStore.getState().cwd
    if (currentCwd === path) return

    // Switch to the latest session for this project, or start fresh
    const sessions = useSessionStore.getState().sessions
    const projectSession = sessions.find(s => s.projectPath === path)
    if (projectSession) {
      await useSessionStore.getState().switchSession(projectSession.id)
    } else {
      window.c4.newSession()
    }
  },
}))
