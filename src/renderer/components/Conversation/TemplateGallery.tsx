interface Template {
  icon: string
  title: string
  description: string
  prompt: string
}

const TEMPLATES: Template[] = [
  {
    icon: '\uD83C\uDFD7\uFE0F',
    title: 'Build a Landing Page',
    description: 'Create a responsive landing page with hero, features, and pricing sections',
    prompt: 'Create a responsive landing page with a hero section, features grid, pricing table, and footer. Use modern CSS and clean HTML.',
  },
  {
    icon: '\uD83D\uDCCA',
    title: 'Analyze a Dataset',
    description: 'Explore a CSV or JSON file \u2014 find patterns, generate stats and visualizations',
    prompt: 'I have a dataset I\'d like you to analyze. Help me explore it, find patterns, generate statistics, and create visualizations.',
  },
  {
    icon: '\uD83D\uDCCB',
    title: 'Write a PRD',
    description: 'Create a structured product requirements document with user stories',
    prompt: 'Help me write a Product Requirements Document (PRD). I\'ll describe the product and you\'ll create a structured PRD with goals, user stories, requirements, and success metrics.',
  },
  {
    icon: '\uD83D\uDD0D',
    title: 'Review My Code',
    description: 'Get a thorough code review with bug detection and improvement suggestions',
    prompt: 'Please review my code thoroughly. Look for bugs, security issues, performance problems, and suggest improvements. I\'ll point you to the files.',
  },
  {
    icon: '\u2699\uFE0F',
    title: 'Automate a Task',
    description: 'Describe a repetitive task and get a script to automate it',
    prompt: 'I have a repetitive task I\'d like to automate. Let me describe it and you can create a script for me.',
  },
  {
    icon: '\uD83E\uDDED',
    title: 'Explore a Codebase',
    description: 'Get a guided tour of any project\'s architecture and key files',
    prompt: 'Give me a guided tour of this project\'s codebase. Explain the architecture, key files, how modules interact, and the tech stack.',
  },
]

interface Props {
  onSelectTemplate: (prompt: string) => void
}

export function TemplateGallery({ onSelectTemplate }: Props) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] px-4">
      <h2 className="text-lg font-semibold text-fg mb-1">What would you like to do?</h2>
      <p className="text-sm text-fg-dim mb-6">Pick a template or type your own message below</p>
      <div className="grid grid-cols-2 gap-4 max-w-lg w-full">
        {TEMPLATES.map((t) => (
          <button
            key={t.title}
            onClick={() => onSelectTemplate(t.prompt)}
            className="text-left rounded-xl border border-surface-active p-5 transition-colors hover:border-accent hover:bg-surface-hover group"
            style={{ backgroundColor: 'var(--color-surface)' }}
          >
            <div className="text-2xl mb-2">{t.icon}</div>
            <div className="text-sm font-semibold text-fg mb-1 group-hover:text-accent transition-colors">{t.title}</div>
            <div className="text-xs text-fg-dim leading-snug line-clamp-2">{t.description}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
