---
name: c4-git-automations
description: "Git integration and automation system for C4.code. Use when building the git status bar, commit dialog, branch selector, automation engine, saved prompt workflows, built-in automations, or custom automation creator. Triggers on: git integration, commit dialog, branch selector, git status, simple-git, automations, saved prompts, workflow templates, automation variables, commit message generation."
---

# C4.code Git & Automations Skill

## Git Integration

Library: `simple-git` in the Electron main process.

### Git Context from CC Sessions

From the spike: CC session transcripts include `gitBranch` in each message entry. The `system` init event also reports `cwd`. Combined with simple-git, this gives full git context.

### Status Bar Git Display

Format: `branch-name +N ~N` where N = file counts.

```typescript
import simpleGit, { SimpleGit, StatusResult } from 'simple-git';

interface GitStatus {
  branch: string;
  added: number;      // new + untracked
  modified: number;
  deleted: number;
  staged: number;
  isClean: boolean;
  ahead: number;      // commits ahead of remote
  behind: number;     // commits behind remote
}

async function getGitStatus(projectPath: string): Promise<GitStatus | null> {
  try {
    const git: SimpleGit = simpleGit(projectPath);
    const isRepo = await git.checkIsRepo();
    if (!isRepo) return null;

    const status: StatusResult = await git.status();
    const branch = await git.branchLocal();

    return {
      branch: branch.current,
      added: status.not_added.length + status.created.length,
      modified: status.modified.length,
      deleted: status.deleted.length,
      staged: status.staged.length,
      isClean: status.isClean(),
      ahead: status.ahead,
      behind: status.behind,
    };
  } catch {
    return null;
  }
}
```

### File Watching for Real-Time Updates

Watch the `.git` directory for changes using chokidar:

```typescript
import chokidar from 'chokidar';

function watchGit(projectPath: string, onChange: (status: GitStatus) => void) {
  const watcher = chokidar.watch(
    [path.join(projectPath, '.git', 'index'), path.join(projectPath, '.git', 'HEAD')],
    { ignoreInitial: true, persistent: true }
  );

  let debounce: NodeJS.Timeout;
  watcher.on('all', () => {
    clearTimeout(debounce);
    debounce = setTimeout(async () => {
      const status = await getGitStatus(projectPath);
      if (status) onChange(status);
    }, 300);
  });

  return watcher;
}
```

Emit updates to renderer: `mainWindow.webContents.send('git-status', status)`.

### Commit Dialog

Triggered by Commit button in chrome bar. Opens a modal dialog.

**Data flow:**

1. Main process gathers:
   - Changed files list with status (modified/added/deleted/staged)
   - Current branch
   - Staged diff (for commit message generation)

```typescript
async function getCommitData(projectPath: string) {
  const git = simpleGit(projectPath);
  const status = await git.status();
  const diff = await git.diff(['--staged']);
  const branch = (await git.branchLocal()).current;

  return {
    branch,
    files: [
      ...status.staged.map(f => ({ path: f, status: 'staged' as const })),
      ...status.modified.map(f => ({ path: f, status: 'modified' as const })),
      ...status.not_added.map(f => ({ path: f, status: 'untracked' as const })),
      ...status.deleted.map(f => ({ path: f, status: 'deleted' as const })),
    ],
    stagedDiff: diff,
  };
}
```

2. Renderer shows dialog with file checkboxes and commit message textarea.

3. "Generate with Claude" sends the staged diff to CC:
```typescript
// Send to the active CC session via the normal prompt path
const prompt = `Generate a concise conventional commit message for these changes. Use the format: type(scope): description. Return ONLY the commit message, no explanation.\n\n\`\`\`diff\n${stagedDiff}\n\`\`\``;
await window.c4.sendPrompt(sessionId, prompt);
// Parse CC's response and populate the commit message field
```

Note: this sends through the normal CC subprocess, so the commit message generation appears in the conversation. An alternative is to spawn a separate ephemeral CC process with `--no-session-persistence` for this purpose.

4. Commit execution:
```typescript
async function commitChanges(projectPath: string, message: string, filesToStage: string[], push: boolean) {
  const git = simpleGit(projectPath);
  if (filesToStage.length > 0) {
    await git.add(filesToStage);
  }
  await git.commit(message);
  if (push) {
    await git.push();
  }
}
```

### Branch Selector

Dropdown triggered by clicking branch name in status bar:

```typescript
async function getBranches(projectPath: string) {
  const git = simpleGit(projectPath);
  const branches = await git.branchLocal();
  return {
    current: branches.current,
    all: branches.all,
  };
}

async function switchBranch(projectPath: string, branchName: string) {
  const git = simpleGit(projectPath);
  await git.checkout(branchName);
}

async function createBranch(projectPath: string, branchName: string) {
  const git = simpleGit(projectPath);
  await git.checkoutLocalBranch(branchName);
}
```

## Automation System

### Data Model

```typescript
interface Automation {
  id: string;
  name: string;
  description: string;
  icon: string;
  promptTemplate: string;          // with {{variable}} placeholders
  variables: AutomationVariable[];
  preActions: AutomationAction[];
  postActions: AutomationAction[];
  projectScope: 'global' | string;
  usageCount: number;
}

interface AutomationVariable {
  name: string;
  label: string;
  type: 'text' | 'file_picker' | 'auto';
  source?: 'git_staged_diff' | 'git_log_5' | 'last_error' | 'clipboard';
  default?: string;
}

interface AutomationAction {
  type: 'read_file' | 'set_model' | 'set_effort' | 'git_commit' | 'run_command' | 'copy_output';
  params: Record<string, string>;
}
```

### Built-in Automations

Stored as JSON in app resources. Loaded into SQLite on first run.

7 built-in automations ship with C4.code:

1. **Code Review** (🔍) — Reviews staged git changes
   - Variable: `git_diff` (auto: git_staged_diff)
   - Prompt: "Review the following git diff for bugs, style issues, security vulnerabilities..."

2. **Write Tests** (🧪) — Generates tests for a file
   - Variable: `file_path` (file_picker)
   - Prompt: "Write comprehensive tests for {{file_path}}..."

3. **Explore Codebase** (🗺️) — Project architecture overview
   - No variables
   - Prompt: "Give me a high-level overview of this project's architecture..."

4. **Fix Build** (🔧) — Diagnoses and fixes build errors
   - Variable: `error` (text, or auto: last_error)
   - Prompt: "The build is failing with this error: {{error}}. Fix it..."

5. **Commit Message** (📝) — Generates conventional commit messages
   - Variable: `git_diff` (auto: git_staged_diff)
   - Prompt: "Generate a conventional commit message... Return ONLY the message."

6. **Refactor** (✨) — Refactors a file for quality
   - Variable: `file_path` (file_picker)
   - Prompt: "Refactor {{file_path}} to improve readability..."

7. **Security Audit** (🛡️) — Audits a file for vulnerabilities
   - Variable: `file_path` (file_picker)
   - Prompt: "Audit {{file_path}} for security vulnerabilities..."

### Auto Variable Resolution

```typescript
async function resolveVariable(variable: AutomationVariable, context: AutomationContext): Promise<string> {
  if (variable.type === 'auto' && variable.source) {
    switch (variable.source) {
      case 'git_staged_diff': {
        const git = simpleGit(context.projectPath);
        return await git.diff(['--staged']);
      }
      case 'git_log_5': {
        const git = simpleGit(context.projectPath);
        const log = await git.log({ maxCount: 5 });
        return log.all.map(c => `${c.hash.slice(0, 7)} ${c.message}`).join('\n');
      }
      case 'last_error': {
        // Find the last tool_result with is_error: true in the conversation
        return context.lastError || '(no recent error found)';
      }
      case 'clipboard': {
        const { clipboard } = require('electron');
        return clipboard.readText();
      }
    }
  }
  // For 'text' and 'file_picker': return value from user input dialog
  return variable.default || '';
}
```

### Execution Flow

```typescript
async function executeAutomation(automation: Automation, userInputs: Record<string, string>, context: AutomationContext) {
  // 1. Resolve all variables
  let prompt = automation.promptTemplate;
  for (const v of automation.variables) {
    const value = v.type === 'auto'
      ? await resolveVariable(v, context)
      : userInputs[v.name] || v.default || '';
    prompt = prompt.replace(new RegExp(`\\{\\{${v.name}\\}\\}`, 'g'), value);
  }

  // 2. Execute pre-actions
  for (const action of automation.preActions) {
    await executeAction(action, context);
  }

  // 3. Send assembled prompt to active CC session
  await window.c4.sendPrompt(context.sessionId, prompt);

  // 4. Track usage
  db.prepare('UPDATE automations SET usage_count = usage_count + 1, updated_at = datetime("now") WHERE id = ?')
    .run(automation.id);

  // 5. Post-actions execute after CC responds (triggered by result event)
  // Store pending post-actions keyed by sessionId
}
```

### Custom Automation Creator UI

Form in Settings > Automations or sidebar "+" button:

Fields:
- Name (text input)
- Icon (emoji text input, shows preview)
- Description (text input)
- Prompt template (textarea, monospace, with `{{variable}}` syntax hint)
- Variables (repeatable section):
  - Name (text, used in `{{name}}` placeholder)
  - Label (text, shown to user at trigger time)
  - Type (dropdown: Text Input, File Picker, Auto)
  - Source (dropdown, only when type=Auto: Git Staged Diff, Git Log, Last Error, Clipboard)
- Scope (radio: Global / Current Project Only)
- Test button: resolves variables and shows the assembled prompt without sending

Save creates a record in SQLite automations table.

### Triggering Automations

Three entry points:
1. **Sidebar** — click automation in the Automations section
2. **Input area** — dropdown picker next to the textarea
3. **Command palette** — Cmd+K, type automation name

All three follow the same flow: if automation has user-input variables, show a compact dialog. Otherwise, execute immediately.