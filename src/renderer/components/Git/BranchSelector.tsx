import { useState, useEffect, useRef } from 'react'
import { useGitStore } from '../../stores/gitStore'

export function BranchSelector() {
  const isOpen = useGitStore(s => s.branchSelectorOpen)
  const close = useGitStore(s => s.closeBranchSelector)
  const currentBranch = useGitStore(s => s.branch)
  const refresh = useGitStore(s => s.refresh)

  const [branches, setBranches] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    setCreating(false)
    setNewName('')
    setError(null)
    window.c4.gitBranches().then(b => setBranches(b.all))
  }, [isOpen])

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        close()
      }
    }
    // Delay to avoid immediate close from the click that opened it
    const timer = setTimeout(() => document.addEventListener('mousedown', handler), 0)
    return () => { clearTimeout(timer); document.removeEventListener('mousedown', handler) }
  }, [isOpen, close])

  // Focus input when creating
  useEffect(() => {
    if (creating) inputRef.current?.focus()
  }, [creating])

  const handleSwitch = async (branch: string) => {
    if (branch === currentBranch) { close(); return }
    setError(null)
    const result = await window.c4.gitSwitchBranch(branch)
    if (!result.ok) {
      setError(result.error || 'Failed to switch branch')
      return
    }
    refresh()
    close()
  }

  const handleCreate = async () => {
    const name = newName.trim()
    if (!name) return
    setError(null)
    const result = await window.c4.gitCreateBranch(name)
    if (!result.ok) {
      setError(result.error || 'Failed to create branch')
      return
    }
    refresh()
    close()
  }

  if (!isOpen) return null

  return (
    <div
      ref={dropdownRef}
      className="absolute bottom-full left-0 mb-1 w-56 rounded-lg border border-border bg-surface shadow-xl z-40 overflow-hidden"
    >
      <div className="max-h-48 overflow-y-auto">
        {branches.map(b => (
          <button
            key={b}
            onClick={() => handleSwitch(b)}
            className={`w-full text-left px-3 py-1.5 text-xs font-mono hover:bg-surface-hover transition-colors flex items-center gap-2 ${
              b === currentBranch ? 'text-tool-mcp' : 'text-fg-muted'
            }`}
          >
            {b === currentBranch && (
              <span className="text-tool-mcp">●</span>
            )}
            <span className="truncate">{b}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="px-3 py-1 text-[11px] text-error border-t border-border">{error}</div>
      )}

      <div className="border-t border-border">
        {creating ? (
          <div className="flex items-center gap-1 px-2 py-1.5">
            <input
              ref={inputRef}
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleCreate()
                if (e.key === 'Escape') setCreating(false)
              }}
              placeholder="branch-name"
              className="flex-1 text-xs font-mono bg-surface rounded px-2 py-1 text-fg outline-none focus:ring-1 focus:ring-accent/40"
            />
            <button
              onClick={handleCreate}
              disabled={!newName.trim()}
              className="text-[11px] px-2 py-1 rounded bg-accent text-bg disabled:opacity-40"
            >
              Create
            </button>
          </div>
        ) : (
          <button
            onClick={() => setCreating(true)}
            className="w-full text-left px-3 py-1.5 text-xs text-accent hover:bg-surface-hover transition-colors"
          >
            + New branch
          </button>
        )}
      </div>
    </div>
  )
}
