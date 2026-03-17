import { useState } from 'react'

export function ThinkingBlock({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const lines = text.split('\n').length

  return (
    <div className="border-l-2 border-accent/40 pl-3 my-1">
      <button
        onClick={() => setExpanded(!expanded)}
        className="text-xs text-accent/70 hover:text-accent flex items-center gap-1.5 transition-colors"
      >
        <svg
          className={`w-3 h-3 transition-transform ${expanded ? 'rotate-90' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
        Thinking{!expanded && <span className="text-fg-dim ml-1">({lines} lines)</span>}
      </button>

      {expanded && (
        <pre className="mt-1.5 text-xs text-fg-dim font-mono whitespace-pre-wrap max-h-64 overflow-y-auto leading-relaxed">
          {text}
        </pre>
      )}
    </div>
  )
}
