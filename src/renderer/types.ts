export type ProcessState = 'idle' | 'spawning' | 'streaming' | 'error'

export interface TextBlock {
  type: 'text'
  text: string
}

export interface ThinkingBlock {
  type: 'thinking'
  thinking: string
}

export interface ToolUseBlock {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
  result?: { content: string; is_error: boolean }
}

export type ContentBlock = TextBlock | ThinkingBlock | ToolUseBlock

export interface Message {
  id: string
  role: 'user' | 'assistant'
  blocks: ContentBlock[]
  usage?: { input_tokens: number; output_tokens: number }
}

export interface StreamingBlock {
  index: number
  type: 'text' | 'thinking' | 'tool_use'
  content: string
  toolName?: string
  toolId?: string
  toolInput?: string
}
