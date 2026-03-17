import { useEffect, useState, useCallback } from 'react'
import { useArtifactStore } from '../../stores/artifactStore'
import { createHighlighter, type Highlighter } from 'shiki'
import { structuredPatch } from 'diff'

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
      themes: ['github-dark-default'],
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
  return type === 'code' ? '#6ec99a' : '#d4a856'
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
                style={{ color: '#3d3d3d', width: 40 }}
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

function DiffView({ lines }: { lines: DiffLine[] }) {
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
                    style={{ backgroundColor: '#141414' }}
                  >
                    {line.text}
                  </td>
                </tr>
              )
            }

            const bgColor =
              line.type === 'add' ? 'rgba(110,201,154,0.07)' :
              line.type === 'del' ? 'rgba(224,108,117,0.07)' :
              'transparent'
            const textColor =
              line.type === 'add' ? '#6ec99a' :
              line.type === 'del' ? '#e06c75' :
              '#636363'
            const borderColor =
              line.type === 'add' ? '#6ec99a' :
              line.type === 'del' ? '#e06c75' :
              'transparent'

            return (
              <tr key={i} style={{ backgroundColor: bgColor }}>
                <td
                  className="text-right px-1.5 select-none align-top"
                  style={{ color: '#3d3d3d', width: 34 }}
                >
                  {line.oldLineNo ?? ''}
                </td>
                <td
                  className="text-right px-1.5 select-none align-top"
                  style={{ color: '#3d3d3d', width: 34 }}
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

// ── Main component ──

export function ArtifactPane() {
  const isOpen = useArtifactStore(s => s.isOpen)
  const activeFile = useArtifactStore(s => s.activeFile)
  const close = useArtifactStore(s => s.close)

  const [highlightedHtml, setHighlightedHtml] = useState('')
  const [diffLines, setDiffLines] = useState<DiffLine[]>([])
  const [copied, setCopied] = useState(false)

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
            theme: 'github-dark-default',
          })
          setHighlightedHtml(html)
        } catch {
          setHighlightedHtml('')
        }
      })
      .catch(() => { if (!cancelled) setHighlightedHtml('') })
    return () => { cancelled = true }
  }, [activeFile])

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
      className="shrink-0 flex flex-col border-l border-[#1b1b1b] overflow-hidden"
      style={{
        width: isOpen ? 480 : 0,
        transition: 'width 250ms ease',
        backgroundColor: '#0c0c0c',
      }}
    >
      {activeFile && (
        <>
          {/* Header */}
          <div className="shrink-0 flex items-center gap-2 px-3 h-10 bg-[#141414] border-b border-[#1b1b1b]">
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
          <div className="flex-1 overflow-auto" style={{ backgroundColor: '#0a0a0a' }}>
            {activeFile.type === 'code' ? (
              <CodeView html={highlightedHtml} content={activeFile.content} />
            ) : (
              <DiffView lines={diffLines} />
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 flex items-center gap-2 px-3 h-10 bg-[#141414] border-t border-[#1b1b1b]">
            <button
              onClick={handleCopy}
              className="text-xs text-fg-muted px-2.5 py-1 rounded border border-[#232323] bg-[#141414] hover:bg-[#1a1a1a] transition-colors"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
            <button
              onClick={handleOpenInEditor}
              className="text-xs text-fg-muted px-2.5 py-1 rounded border border-[#232323] bg-[#141414] hover:bg-[#1a1a1a] transition-colors"
            >
              Open in Editor
            </button>
          </div>
        </>
      )}
    </div>
  )
}
