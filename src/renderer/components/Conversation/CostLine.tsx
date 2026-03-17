interface Props {
  usage: { input_tokens: number; output_tokens: number }
  cost?: number
}

function fmt(n: number): string {
  return n.toLocaleString()
}

export function CostLine({ usage, cost }: Props) {
  return (
    <div className="flex items-center gap-3 text-[11px] text-fg-faint font-mono pt-1">
      <span title="Input tokens">&uarr; {fmt(usage.input_tokens)}</span>
      <span title="Output tokens">&darr; {fmt(usage.output_tokens)}</span>
      {cost !== undefined && cost > 0 && (
        <span title="Cost">${cost.toFixed(4)}</span>
      )}
    </div>
  )
}
