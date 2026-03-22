import { create } from 'zustand'

const EXT_TO_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript',
  js: 'javascript', jsx: 'javascript',
  py: 'python', rs: 'rust', go: 'go',
  json: 'json', yaml: 'yaml', yml: 'yaml',
  md: 'markdown', sh: 'bash', bash: 'bash',
  css: 'css', html: 'html', sql: 'sql',
  toml: 'toml',
}

export function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || ''
  return EXT_TO_LANG[ext] || 'text'
}

export interface ActiveFile {
  path: string
  content: string
  language: string
  type: 'code' | 'diff'
  beforeContent?: string
  afterContent?: string
}

interface ArtifactState {
  isOpen: boolean
  activeFile: ActiveFile | null
  width: number
  openArtifact: (file: ActiveFile) => void
  close: () => void
  setWidth: (w: number) => void
}

export const useArtifactStore = create<ArtifactState>((set) => ({
  isOpen: false,
  activeFile: null,
  width: 480,
  openArtifact: (file) => set({ isOpen: true, activeFile: file }),
  close: () => set({ isOpen: false, activeFile: null }),
  setWidth: (w) => set({ width: Math.max(280, Math.min(w, 900)) }),
}))
