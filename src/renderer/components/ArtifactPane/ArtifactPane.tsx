import { useEffect, useState, useCallback, useRef } from 'react'
import { useArtifactStore } from '../../stores/artifactStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { getTheme } from '../../themes'
import { createHighlighter, type Highlighter } from 'shiki'
import { structuredPatch } from 'diff'
import { marked } from 'marked'

// ── Shiki singleton ──

const LANGS = [
  'typescript', 'javascript', 'python', 'rust', 'go',
  'json', 'yaml', 'markdown', 'bash', 'css', 'html',
  'sql', 'toml',
]

let hlInstance: Highlighter | null = null
let hlLoading: Promise<Highlighter> | null = null

function getHighlighter(): Promise<Highlighter> {
  if (hlInstance) return Promise.resolve(hlInstance)
  if (!hlLoading) {
    hlLoading = createHighlighter({
      themes: ['github-dark-default', 'github-light-default'],
      langs: LANGS,
    }).then(hl => { hlInstance = hl; return hl })
  }
  return hlLoading
}

// ── Diff computation ──

interface DiffLine {
  type: 'hunk' | 'add' | 'del' | 'ctx'
  text: string
  oldLineNo?: number
  newLineNo?: number
}

function computeDiff(before: string, after: string, filePath: string): DiffLine[] {
  const patch = structuredPatch(filePath, filePath, before, after, '', '', { context: 3 })
  const lines: DiffLine[] = []

  for (const hunk of patch.hunks) {
    lines.push({
      type: 'hunk',
      text: `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
    })
    let oldLine = hunk.oldStart
    let newLine = hunk.newStart

    for (const line of hunk.lines) {
      const prefix = line[0]
      const content = line.slice(1)
      if (prefix === '+') {
        lines.push({ type: 'add', text: content, newLineNo: newLine++ })
      } else if (prefix === '-') {
        lines.push({ type: 'del', text: content, oldLineNo: oldLine++ })
      } else {
        lines.push({ type: 'ctx', text: content, oldLineNo: oldLine++, newLineNo: newLine++ })
      }
    }
  }
  return lines
}

// ── Badge color ──

function badgeColor(type: 'code' | 'diff'): string {
  return type === 'code' ? 'var(--color-tool-write)' : 'var(--color-tool-edit)'
}

// ── Sub-components ──

function CodeView({ html, content }: { html: string; content: string }) {
  if (html) {
    return (
      <div
        className="text-xs font-mono p-4 [&_pre]:!bg-transparent [&_code]:!bg-transparent"
        dangerouslySetInnerHTML={{ __html: html }}
        style={{ lineHeight: '1.6' }}
      />
    )
  }

  // Fallback: plain text with line numbers
  const lines = content.split('\n')
  return (
    <div className="text-xs font-mono" style={{ lineHeight: '1.6' }}>
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i}>
              <td
                className="text-right pr-3 pl-2 select-none align-top"
                style={{ color: 'var(--color-fg-faint)', width: 40 }}
              >
                {i + 1}
              </td>
              <td className="pr-4 text-fg whitespace-pre-wrap break-all">
                {line || '\n'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DiffView({ lines, isLight }: { lines: DiffLine[]; isLight: boolean }) {
  if (lines.length === 0) {
    return <div className="text-xs text-fg-dim font-mono p-4">No changes</div>
  }

  return (
    <div className="text-xs font-mono" style={{ lineHeight: '1.6' }}>
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, i) => {
            if (line.type === 'hunk') {
              return (
                <tr key={i}>
                  <td
                    colSpan={3}
                    className="px-3 py-1 text-fg-dim"
                    style={{ backgroundColor: 'var(--color-surface)' }}
                  >
                    {line.text}
                  </td>
                </tr>
              )
            }

            const diffBgPct = isLight ? '15%' : '7%'
            const bgColor =
              line.type === 'add' ? `color-mix(in srgb, var(--color-diff-add) ${diffBgPct}, transparent)` :
              line.type === 'del' ? `color-mix(in srgb, var(--color-diff-del) ${diffBgPct}, transparent)` :
              'transparent'
            const textColor =
              line.type === 'add' ? 'var(--color-diff-add)' :
              line.type === 'del' ? 'var(--color-diff-del)' :
              'var(--color-fg-dim)'
            const borderColor =
              line.type === 'add' ? 'var(--color-diff-add)' :
              line.type === 'del' ? 'var(--color-diff-del)' :
              'transparent'

            return (
              <tr key={i} style={{ backgroundColor: bgColor }}>
                <td
                  className="text-right px-1.5 select-none align-top"
                  style={{ color: 'var(--color-fg-faint)', width: 34 }}
                >
                  {line.oldLineNo ?? ''}
                </td>
                <td
                  className="text-right px-1.5 select-none align-top"
                  style={{ color: 'var(--color-fg-faint)', width: 34 }}
                >
                  {line.newLineNo ?? ''}
                </td>
                <td
                  className="pr-4 whitespace-pre-wrap break-all"
                  style={{
                    color: textColor,
                    borderLeft: `3px solid ${borderColor}`,
                    paddingLeft: 8,
                  }}
                >
                  {line.text || '\n'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Rendered markdown view ──

function RenderedMarkdownView({ content }: { content: string }) {
  const html = marked.parse(content) as string
  return (
    <div
      className="md-content text-sm leading-relaxed text-fg p-5"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

// ── Main component ──

export function ArtifactPane() {
  const isOpen = useArtifactStore(s => s.isOpen)
  const activeFile = useArtifactStore(s => s.activeFile)
  const close = useArtifactStore(s => s.close)
  const width = useArtifactStore(s => s.width)
  const setWidth = useArtifactStore(s => s.setWidth)
  const themeId = useSettingsStore(s => s.theme)
  const isLight = getTheme(themeId).type === 'light'

  const [highlightedHtml, setHighlightedHtml] = useState('')
  const [diffLines, setDiffLines] = useState<DiffLine[]>([])
  const [copied, setCopied] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [renderMarkdown, setRenderMarkdown] = useState(false)
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null)

  // Resize drag handlers
  useEffect(() => {
    if (!dragging) return
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return
      const delta = dragRef.current.startX - e.clientX
      setWidth(dragRef.current.startWidth + delta)
    }
    const onMouseUp = () => {
      setDragging(false)
      dragRef.current = null
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [dragging, setWidth])

  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault()
    dragRef.current = { startX: e.clientX, startWidth: width }
    setDragging(true)
  }

  // Escape to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, close])

  // Reset rendered mode when file changes
  useEffect(() => {
    setRenderMarkdown(false)
  }, [activeFile?.path])

  const isMarkdownFile = activeFile?.language === 'markdown'

  // Syntax highlight for code view
  useEffect(() => {
    if (!activeFile || activeFile.type !== 'code') {
      setHighlightedHtml('')
      return
    }
    let cancelled = false
    getHighlighter()
      .then(hl => {
        if (cancelled) return
        try {
          const html = hl.codeToHtml(activeFile.content, {
            lang: activeFile.language,
            theme: isLight ? 'github-light-default' : 'github-dark-default',
          })
          setHighlightedHtml(html)
        } catch {
          setHighlightedHtml('')
        }
      })
      .catch(() => { if (!cancelled) setHighlightedHtml('') })
    return () => { cancelled = true }
  }, [activeFile, isLight])

  // Compute diff for diff view
  useEffect(() => {
    if (!activeFile || activeFile.type !== 'diff' || !activeFile.beforeContent || !activeFile.afterContent) {
      setDiffLines([])
      return
    }
    setDiffLines(computeDiff(activeFile.beforeContent, activeFile.afterContent, activeFile.path))
  }, [activeFile])

  const handleCopy = useCallback(async () => {
    if (!activeFile) return
    const text = activeFile.type === 'diff' ? (activeFile.afterContent || activeFile.content) : activeFile.content
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }, [activeFile])

  const handleOpenInEditor = useCallback(() => {
    if (!activeFile) return
    window.c4.openInEditor(activeFile.path)
  }, [activeFile])

  const langLabel = activeFile?.language.toUpperCase() || ''

  return (
    <div
      className="shrink-0 flex flex-col overflow-hidden relative"
      style={{
        width: isOpen ? width : 0,
        transition: dragging ? 'none' : 'width 250ms ease',
        backgroundColor: 'var(--color-bg)',
      }}
    >
      {/* Resize handle */}
      {isOpen && (
        <div
          onMouseDown={onResizeStart}
          className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize z-10 hover:bg-accent/40 transition-colors"
          style={{ backgroundColor: dragging ? 'var(--color-accent)' : 'transparent' }}
        />
      )}
      {activeFile && (
        <>
          {/* Header */}
          <div className="shrink-0 flex items-center gap-2 px-3 h-11 bg-surface border-b border-border">
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0"
              style={{
                color: badgeColor(activeFile.type),
                backgroundColor: badgeColor(activeFile.type) + '15',
              }}
            >
              {langLabel}
            </span>
            <span className="text-xs text-fg-muted font-mono truncate" title={activeFile.path}>
              {activeFile.path}
            </span>
            <button
              onClick={close}
              className="ml-auto text-fg-dim hover:text-fg text-lg leading-none px-1 shrink-0"
            >
              ×
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-auto bg-bg-deep">
            {renderMarkdown && isMarkdownFile ? (
              <RenderedMarkdownView content={activeFile.content} />
            ) : activeFile.type === 'code' ? (
              <CodeView html={highlightedHtml} content={activeFile.content} />
            ) : (
              <DiffView lines={diffLines} isLight={isLight} />
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 flex items-center gap-2 px-3 h-11 bg-surface border-t border-border">
            <button
              onClick={handleCopy}
              className="text-xs text-fg-muted px-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-hover transition-colors"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button
              onClick={handleOpenInEditor}
              className="text-xs text-fg-muted px-2.5 py-1 rounded border border-border bg-surface hover:bg-surface-hover transition-colors"
            >
              Open in Editor
            </button>
            {isMarkdownFile && activeFile.type === 'code' && (
              <button
                onClick={() => setRenderMarkdown(!renderMarkdown)}
                className={`text-xs px-2.5 py-1 rounded border transition-colors ${
                  renderMarkdown
                    ? 'text-accent border-accent/30 bg-accent/10 hover:bg-accent/15'
                    : 'text-fg-muted border-border bg-surface hover:bg-surface-hover'
                }`}
              >
                {renderMarkdown ? 'Source' : 'Rendered'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
