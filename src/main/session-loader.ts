import { readFileSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'

interface LoadedBlock {
  type: string
  text?: string
  thinking?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
  result?: { content: string; is_error: boolean }
}

interface LoadedMessage {
  id: string
  role: 'user' | 'assistant'
  blocks: LoadedBlock[]
  usage?: { input_tokens: number; output_tokens: number }
}

export function loadConversation(sessionId: string, projectPathEncoded: string): LoadedMessage[] {
  const filePath = join(
    homedir(), '.claude', 'projects', projectPathEncoded, `${sessionId}.jsonl`
  )

  let content: string
  try {
    content = readFileSync(filePath, 'utf-8')
  } catch {
    return []
  }

  const lines = content.split('\n').filter(l => l.trim())
  const messages: LoadedMessage[] = []

  for (const line of lines) {
    let entry: Record<string, unknown>
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }

    // Skip sidechains and non-message types
    if (entry.isSidechain) continue

    const msg = entry.message as Record<string, unknown> | undefined
    if (!msg) continue

    if (entry.type === 'user' && msg.role === 'user') {
      const c = msg.content
      if (typeof c === 'string') {
        messages.push({
          id: (entry.uuid as string) || `u-${messages.length}`,
          role: 'user',
          blocks: [{ type: 'text', text: c }],
        })
      } else if (Array.isArray(c)) {
        // Tool results — attach to previous assistant's tool_use blocks
        for (const block of c) {
          if (block.type !== 'tool_result') continue
          for (let i = messages.length - 1; i >= 0; i--) {
            const m = messages[i]
            if (m.role !== 'assistant') continue
            const tb = m.blocks.find(
              (b: LoadedBlock) => b.type === 'tool_use' && b.id === block.tool_use_id
            )
            if (tb) {
              tb.result = {
                content: typeof block.content === 'string' ? block.content : JSON.stringify(block.content),
                is_error: block.is_error || false,
              }
              break
            }
          }
        }
      }
    }

    if (entry.type === 'assistant' && msg.role === 'assistant') {
      const rawContent = msg.content as Array<Record<string, unknown>> | undefined
      if (!Array.isArray(rawContent)) continue

      const blocks: LoadedBlock[] = rawContent
        .map((b): LoadedBlock | null => {
          if (b.type === 'text') return { type: 'text', text: b.text as string }
          if (b.type === 'thinking') return { type: 'thinking', thinking: b.thinking as string }
          if (b.type === 'tool_use') return {
            type: 'tool_use',
            id: b.id as string,
            name: b.name as string,
            input: (b.input as Record<string, unknown>) || {},
          }
          return null
        })
        .filter((b): b is LoadedBlock => b !== null)

      if (blocks.length === 0) continue

      const usage = msg.usage as Record<string, number> | undefined

      messages.push({
        id: (entry.uuid as string) || (msg.id as string) || `a-${messages.length}`,
        role: 'assistant',
        blocks,
        usage: usage ? {
          input_tokens: usage.input_tokens || 0,
          output_tokens: usage.output_tokens || 0,
        } : undefined,
      })
    }
  }

  return messages
}
