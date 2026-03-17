export interface StreamParser {
  feed(chunk: string): void
}

export function createStreamParser(onEvent: (event: unknown) => void): StreamParser {
  let buffer = ''

  return {
    feed(chunk: string) {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        try {
          onEvent(JSON.parse(trimmed))
        } catch {
          console.warn('[stream-parser] Bad JSON:', trimmed.slice(0, 120))
        }
      }
    }
  }
}
