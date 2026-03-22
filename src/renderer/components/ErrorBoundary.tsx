import React from 'react'

interface Props {
  name: string
  fallback?: React.ReactNode
  children: React.ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.name}]`, error, errorInfo.componentStack)
  }

  handleRetry = (): void => {
    this.setState({ hasError: false, error: null })
  }

  handleReload = (): void => {
    window.location.reload()
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    if (this.props.fallback) {
      return this.props.fallback
    }

    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center bg-bg">
        <div className="text-fg-dim text-sm mb-2">
          Something went wrong in <span className="text-fg font-medium">{this.props.name}</span>
        </div>
        <div className="text-xs text-error bg-error/5 rounded-lg px-3 py-2 max-w-md mb-4 font-mono break-words">
          {this.state.error?.message || 'Unknown error'}
        </div>
        <div className="flex gap-2">
          <button
            aria-label="Try again"
            onClick={this.handleRetry}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-accent/15 text-accent hover:bg-accent/25 transition-colors"
          >
            Try Again
          </button>
          <button
            aria-label="Reload"
            onClick={this.handleReload}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-surface-hover text-fg-muted hover:text-fg transition-colors"
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
