import { useState, useEffect, useCallback } from 'react'
import { useConversationStore } from '../../stores/conversationStore'
import { useArtifactStore, detectLanguage } from '../../stores/artifactStore'

interface ResolvedClaudeMd {
  path: string
  content: string
}

function ReferenceItem({
  label,
  filePath,
  isClaudeMd,
  onClick,
  onContextMenu,
}: {
  label: string
  filePath: string
  isClaudeMd?: boolean
  onClick: () => void
  onContextMenu?: (e: React.MouseEvent) => void
}) {
  return (
    <button
      onClick={onClick}
      onContextMenu={onContextMenu}
      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer flex items-center gap-2 group"
      title={filePath}
    >
      <span className="text-sm shrink-0" style={{ color: isClaudeMd ? 'var(--color-accent)' : 'var(--color-fg-dim)' }}>
        {isClaudeMd ? '◈' : '◇'}
      </span>
      <span className="text-[13px] text-fg-muted group-hover:text-fg truncate">{label}</span>
    </button>
  )
}

export function ReferencesList() {
  const cwd = useConversationStore(s => s.cwd)
  const openArtifact = useArtifactStore(s => s.openArtifact)
  const [claudeMd, setClaudeMd] = useState<ResolvedClaudeMd | null>(null)
  const [references, setReferences] = useState<ReferenceEntry[]>([])
  const [collapsed, setCollapsed] = useState(false)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; refId: number } | null>(null)

  const loadData = useCallback(async () => {
    if (!cwd) {
      setClaudeMd(null)
      setReferences([])
      return
    }

    // Check for CLAUDE.md in two locations
    const paths = [`${cwd}/CLAUDE.md`, `${cwd}/.claude/CLAUDE.md`]
    let found: ResolvedClaudeMd | null = null
    for (const p of paths) {
      const result = await window.c4.readFile(p).catch(() => ({ content: null, error: 'not found' }))
      if (result.content !== null) {
        found = { path: p, content: result.content }
        break
      }
    }
    setClaudeMd(found)

    // Load pinned references
    const refs = await window.c4.listReferences(cwd).catch(() => [] as ReferenceEntry[])
    setReferences(refs)
  }, [cwd])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleOpenFile = async (filePath: string) => {
    try {
      const result = await window.c4.readFile(filePath)
      openArtifact({
        path: filePath,
        content: result.content || '',
        language: detectLanguage(filePath),
        type: 'code',
      })
    } catch {
      // ignore read errors
    }
  }

  const handleOpenClaudeMd = () => {
    if (!claudeMd) return
    openArtifact({
      path: claudeMd.path,
      content: claudeMd.content,
      language: 'markdown',
      type: 'code',
    })
  }

  const handleContextMenu = (e: React.MouseEvent, refId: number) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, refId })
  }

  const handleUnpin = async (refId: number) => {
    setContextMenu(null)
    await window.c4.unpinReference(refId)
    loadData()
  }

  // Close context menu on click outside
  useEffect(() => {
    if (!contextMenu) return
    const handleClick = () => setContextMenu(null)
    window.addEventListener('click', handleClick)
    return () => window.removeEventListener('click', handleClick)
  }, [contextMenu])

  const totalCount = (claudeMd ? 1 : 0) + references.length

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
          References
          {totalCount > 0 && (
            <span className="ml-1 text-[10px] text-fg-dim">{totalCount}</span>
          )}
        </button>
      </div>
      {!collapsed && (
        <div className="space-y-0.5">
          {claudeMd && (
            <ReferenceItem
              label="CLAUDE.md"
              filePath={claudeMd.path}
              isClaudeMd
              onClick={handleOpenClaudeMd}
            />
          )}
          {references.map(ref => {
            const fileName = ref.file_path.split('/').pop() || ref.file_path
            return (
              <ReferenceItem
                key={ref.id}
                label={fileName}
                filePath={ref.file_path}
                onClick={() => handleOpenFile(ref.file_path)}
                onContextMenu={(e) => handleContextMenu(e, ref.id)}
              />
            )
          })}
          {totalCount === 0 && (
            <p className="px-3 py-1.5 text-[12px] text-fg-dim">No references found</p>
          )}
        </div>
      )}

      {/* Context menu for unpin */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-surface border border-surface-active rounded-lg shadow-lg py-1 min-w-[120px]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            onClick={() => handleUnpin(contextMenu.refId)}
            className="w-full text-left px-3 py-1.5 text-[13px] text-fg-muted hover:bg-surface-hover hover:text-fg transition-colors"
          >
            Unpin
          </button>
        </div>
      )}
    </div>
  )
}
