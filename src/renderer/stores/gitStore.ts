import { create } from 'zustand'

interface GitState {
  branch: string
  added: number
  modified: number
  deleted: number
  staged: number
  isClean: boolean
  hasGit: boolean

  // UI state
  commitDialogOpen: boolean
  branchSelectorOpen: boolean

  setStatus: (status: GitStatus) => void
  openCommitDialog: () => void
  closeCommitDialog: () => void
  openBranchSelector: () => void
  closeBranchSelector: () => void
  refresh: () => Promise<void>
}

export const useGitStore = create<GitState>((set) => ({
  branch: '',
  added: 0,
  modified: 0,
  deleted: 0,
  staged: 0,
  isClean: true,
  hasGit: false,
  commitDialogOpen: false,
  branchSelectorOpen: false,

  setStatus: (status) => set({
    branch: status.branch,
    added: status.added,
    modified: status.modified,
    deleted: status.deleted,
    staged: status.staged,
    isClean: status.isClean,
    hasGit: status.hasGit,
  }),

  openCommitDialog: () => set({ commitDialogOpen: true }),
  closeCommitDialog: () => set({ commitDialogOpen: false }),
  openBranchSelector: () => set({ branchSelectorOpen: true }),
  closeBranchSelector: () => set({ branchSelectorOpen: false }),

  refresh: async () => {
    const status = await window.c4.gitStatus()
    set({
      branch: status.branch,
      added: status.added,
      modified: status.modified,
      deleted: status.deleted,
      staged: status.staged,
      isClean: status.isClean,
      hasGit: status.hasGit,
    })
  },
}))
