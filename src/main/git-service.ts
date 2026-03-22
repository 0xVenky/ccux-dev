import { simpleGit, type SimpleGit, type StatusResult } from 'simple-git'
import { watch, type FSWatcher } from 'chokidar'
import { join, resolve } from 'path'
import { existsSync } from 'fs'

export interface GitStatus {
  branch: string
  added: number
  modified: number
  deleted: number
  staged: number
  isClean: boolean
  hasGit: boolean
}

export interface GitBranches {
  current: string
  all: string[]
}

export class GitService {
  private git: SimpleGit | null = null
  private watcher: FSWatcher | null = null
  private projectPath: string | null = null
  private onChange: (() => void) | null = null

  async setProject(projectPath: string, onChange: () => void): Promise<void> {
    this.stopWatching()
    this.onChange = onChange

    const resolved = resolve(projectPath)
    const gitDir = join(resolved, '.git')
    if (!existsSync(gitDir)) {
      this.git = null
      this.projectPath = null
      onChange()
      return
    }

    this.projectPath = resolved
    this.git = simpleGit(resolved)

    // Watch .git/index and .git/HEAD for changes
    this.watcher = watch(
      [join(gitDir, 'index'), join(gitDir, 'HEAD'), join(gitDir, 'refs')],
      { ignoreInitial: true, depth: 2 }
    )
    this.watcher.on('all', () => onChange())
    onChange()
  }

  async getStatus(): Promise<GitStatus> {
    if (!this.git) {
      return { branch: '', added: 0, modified: 0, deleted: 0, staged: 0, isClean: true, hasGit: false }
    }

    try {
      const status: StatusResult = await this.git.status()
      return {
        branch: status.current || 'HEAD',
        added: status.not_added.length + status.created.length,
        modified: status.modified.length,
        deleted: status.deleted.length,
        staged: status.staged.length,
        isClean: status.isClean(),
        hasGit: true,
      }
    } catch {
      return { branch: '', added: 0, modified: 0, deleted: 0, staged: 0, isClean: true, hasGit: false }
    }
  }

  async getBranches(): Promise<GitBranches> {
    if (!this.git) return { current: '', all: [] }
    try {
      const summary = await this.git.branchLocal()
      return { current: summary.current, all: summary.all }
    } catch {
      return { current: '', all: [] }
    }
  }

  async switchBranch(branch: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.git) return { ok: false, error: 'No git repository' }
    try {
      await this.git.checkout(branch)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  async createBranch(name: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.git) return { ok: false, error: 'No git repository' }
    try {
      await this.git.checkoutLocalBranch(name)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  async getStagedDiff(): Promise<string> {
    if (!this.git) return ''
    try {
      return await this.git.diff(['--staged'])
    } catch {
      return ''
    }
  }

  async getUnstagedDiff(): Promise<string> {
    if (!this.git) return ''
    try {
      return await this.git.diff()
    } catch {
      return ''
    }
  }

  async commit(message: string, files: string[]): Promise<{ ok: boolean; error?: string; hash?: string }> {
    if (!this.git) return { ok: false, error: 'No git repository' }
    try {
      if (files.length > 0) {
        await this.git.add(files)
      }
      const result = await this.git.commit(message)
      return { ok: true, hash: result.commit }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  async push(): Promise<{ ok: boolean; error?: string }> {
    if (!this.git) return { ok: false, error: 'No git repository' }
    try {
      await this.git.push()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  }

  async getFileStatuses(): Promise<Array<{ path: string; status: string; staged: boolean }>> {
    if (!this.git) return []
    try {
      const status = await this.git.status()
      const files: Array<{ path: string; status: string; staged: boolean }> = []

      for (const f of status.created) files.push({ path: f, status: 'new', staged: true })
      for (const f of status.modified) files.push({ path: f, status: 'modified', staged: false })
      for (const f of status.deleted) files.push({ path: f, status: 'deleted', staged: false })
      for (const f of status.not_added) files.push({ path: f, status: 'new', staged: false })
      for (const f of status.staged) {
        if (!files.some(x => x.path === f)) {
          files.push({ path: f, status: 'staged', staged: true })
        }
      }
      // Mark files in the index as staged
      for (const f of status.files) {
        const existing = files.find(x => x.path === f.path)
        if (existing && f.index !== ' ' && f.index !== '?') {
          existing.staged = true
        }
      }

      return files
    } catch {
      return []
    }
  }

  stopWatching(): void {
    if (this.watcher) {
      this.watcher.close()
      this.watcher = null
    }
  }

  destroy(): void {
    this.stopWatching()
    this.git = null
    this.projectPath = null
  }
}
