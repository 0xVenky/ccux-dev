---
name: c4-artifact-pane
description: "Building the artifact pane in C4.code — code viewer, diff viewer, markdown preview, and CLAUDE.md editor. Use when implementing the right panel that shows file contents, syntax highlighting, diff rendering, or editable CLAUDE.md. Triggers on: artifact pane, code view, diff view, syntax highlighting, shiki, diff rendering, file preview, CLAUDE.md editor, markdown preview, artifact tabs."
---

# C4.code Artifact Pane Skill

## When the Pane Opens

The artifact pane opens when a user clicks a tool card that has `hasArtifact: true`. From the spike, artifact-producing tools are:

- `Write` — new file creation. Input has `file_path` and `content`.
- `Edit` — file modification. Input has `file_path`, `old_string`, `new_string`.
- `MultiEdit` — multiple edits to one file. Input has `file_path` and array of edits.

Read, Bash, Grep, Glob do NOT produce artifacts (though Bash output is expandable inline).

## Extracting File Content for the Pane

### For Write (new file)

The tool_use input contains the full file content:
```typescript
// From assistant event, content block:
// { type: "tool_use", name: "Write", input: { file_path: "src/utils/kpi.ts", content: "..." } }
// The content IS the file. Render it directly.
```

Alternatively, after the tool_result confirms success, read the file from disk:
```typescript
const content = await window.c4.readFile(toolEvent.input.file_path);
```

### For Edit (file modification)

To show a diff, you need before and after content:

**Strategy 1 — Capture before content proactively:**
When a tool_use block with name "Edit" appears (from the assistant event), immediately read the file from disk BEFORE the tool_result arrives:
```typescript
// On assistant event with tool_use Edit:
const beforeContent = await window.c4.readFile(input.file_path);
// Store: pendingDiffs.set(toolId, { filePath: input.file_path, before: beforeContent });

// On user event with tool_result for this toolId:
const afterContent = await window.c4.readFile(input.file_path);
// Now compute diff between before and after
```

**Strategy 2 — Use Edit input fields:**
The Edit tool_use has `old_string` and `new_string` in the input. You can construct a minimal diff directly from these:
```typescript
// { name: "Edit", input: { file_path: "...", old_string: "const x = 1;", new_string: "const x = 2;" } }
// This gives you the exact change without reading files
```

Strategy 2 is simpler but only shows the changed lines, not surrounding context. Strategy 1 gives full-file diff with context. Use Strategy 1 for the pane, Strategy 2 as fallback.

### For MultiEdit

Same as Edit but with multiple old_string/new_string pairs. Apply all edits sequentially to construct the diff.

## State

```typescript
interface ArtifactState {
  isOpen: boolean;
  activeArtifactId: string | null;
  artifacts: Map<string, Artifact>;   // keyed by toolId
  activeTab: string;                  // toolId of active tab
}

interface Artifact {
  id: string;                         // toolId from tool_use block
  title: string;                      // file path
  type: 'code' | 'diff' | 'markdown' | 'claudemd';
  language: string;                   // detected from file extension
  content?: string;                   // file content for code view
  beforeContent?: string;             // for diff computation
  afterContent?: string;              // for diff computation
  diffLines?: DiffLine[];             // computed diff
}

interface DiffLine {
  type: 'add' | 'del' | 'ctx';
  lineOld: number | null;
  lineNew: number | null;
  content: string;
}
```

## Code View

Uses `shiki` for syntax highlighting.

```typescript
import { createHighlighter } from 'shiki';

// Initialize once, reuse
const highlighter = await createHighlighter({
  themes: ['github-dark-default'],
  langs: ['typescript', 'javascript', 'python', 'rust', 'go', 'solidity',
          'html', 'css', 'json', 'yaml', 'toml', 'markdown', 'bash',
          'sql', 'swift', 'zig', 'c', 'cpp'],
});

function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    py: 'python', rs: 'rust', go: 'go', sol: 'solidity',
    html: 'html', css: 'css', json: 'json', yaml: 'yaml', yml: 'yaml',
    toml: 'toml', md: 'markdown', sh: 'bash', bash: 'bash',
    sql: 'sql', swift: 'swift', zig: 'zig', c: 'c', cpp: 'cpp', h: 'c',
  };
  return map[ext || ''] || 'text';
}
```

Render with line numbers:
- Line number column: 40px, right-aligned, dim (#3d3d3d), user-select: none
- Code: highlighted HTML from shiki, monospace font
- Hover: subtle background highlight per line (#1a1a1a)

## Diff View

Compute unified diff using the `diff` npm package:

```typescript
import { createTwoFilesPatch, structuredPatch } from 'diff';

function computeDiff(filePath: string, before: string, after: string): DiffLine[] {
  const patch = structuredPatch(filePath, filePath, before, after, '', '', { context: 3 });
  const lines: DiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const hunk of patch.hunks) {
    oldLine = hunk.oldStart;
    newLine = hunk.newStart;

    for (const line of hunk.lines) {
      if (line.startsWith('+')) {
        lines.push({ type: 'add', lineOld: null, lineNew: newLine++, content: line.slice(1) });
      } else if (line.startsWith('-')) {
        lines.push({ type: 'del', lineOld: oldLine++, lineNew: null, content: line.slice(1) });
      } else {
        lines.push({ type: 'ctx', lineOld: oldLine++, lineNew: newLine++, content: line.slice(1) });
      }
    }
  }
  return lines;
}
```

Render:
- Context lines: dim text (#636363), transparent background
- Added: green text (#6ec99a), green bg (rgba(110,201,154,0.07)), 3px green left border
- Deleted: red text (#e06c75), red bg (rgba(224,108,117,0.07)), 3px red left border
- Line numbers: two columns (old, new), dim, 34px each, separated by border
- Prefix column: "+" / "-" / " " with 16px width

Hunk navigation: ]c / [c keyboard shortcuts. Find next/prev line where type changes from ctx to add/del.

## Markdown View

For `.md` files. Use `marked` for parsing:

```typescript
import { marked } from 'marked';

const html = marked(content, {
  gfm: true,
  breaks: false,
});
```

Style the rendered HTML:
- h1: 20px, weight 600, #e2e2e2
- h2: 16px, weight 600, #e2e2e2
- h3: 14px, weight 500, #a0a0a0
- p: 14px, weight 400, #a0a0a0, line-height 1.7
- code (inline): #6bc5c5 on #212121, 4px radius
- code blocks: syntax highlighted via shiki, #0a0a0a bg, 8px radius
- links: #a78bfa, underline on hover
- tables: #232323 borders, alternating row bg

## CLAUDE.md Editor

Special mode when the user opens CLAUDE.md from the References section.

- Detect by file path ending in `CLAUDE.md` or `.claude/CLAUDE.md`
- Render as editable textarea with monospace font and line numbers
- Save button in footer: writes content via IPC `write-file` to main process
- Toast notification on save: "CLAUDE.md saved — changes apply on next interaction"
- Auto-create CLAUDE.md checkpoint in session intelligence DB on save

For a richer experience in later ships, consider embedding Monaco Editor. But for MVP, a styled textarea is sufficient.

## Artifact Tabs

When one CC response produces multiple Write/Edit tool_uses (common in refactors), collect all artifact-producing tool events from that response into tabs.

Header shows tabs with just the filename (last path segment). Active tab highlighted with bottom border (#a78bfa). Click or Cmd+[ / Cmd+] to cycle.

## Footer Actions

- **Copy**: copies content to clipboard via `navigator.clipboard.writeText()`
- **Open in $EDITOR**: IPC to main process → `child_process.exec('${editor} ${filePath}')` where editor is detected from $EDITOR env var or defaults to `code` (VS Code)

## Transitions

- Pane width: 0 → 480px over 250ms ease
- Content: fade in 100ms after slide completes
- Close: reverse (fade out, then slide)

Use CSS transitions on the pane container:
```css
transition: width 0.25s ease, min-width 0.25s ease;
```