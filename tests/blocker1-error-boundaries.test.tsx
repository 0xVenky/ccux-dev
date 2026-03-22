/**
 * BLOCKER 1: Error Boundaries
 *
 * Tests that the app survives component crashes without going to a white screen.
 * Each major section (sidebar, conversation, artifact, dashboard) should fail
 * independently — one crashing must not kill the others.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React from 'react'

// ── ErrorBoundary component tests ──

describe('ErrorBoundary component', () => {
  // Suppress React error boundary console.error noise during tests
  const originalError = console.error
  beforeEach(() => {
    console.error = vi.fn()
  })
  afterEach(() => {
    console.error = originalError
  })

  function BombComponent({ shouldThrow = true }: { shouldThrow?: boolean }) {
    if (shouldThrow) throw new Error('Component exploded')
    return <div>Safe content</div>
  }

  it('should exist as an importable component', async () => {
    // This test fails until ErrorBoundary.tsx is created
    const mod = await import('../src/renderer/components/ErrorBoundary')
    expect(mod.ErrorBoundary).toBeDefined()
  })

  it('renders children normally when no error', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="test">
        <div>Hello world</div>
      </ErrorBoundary>
    )
    expect(screen.getByText('Hello world')).toBeInTheDocument()
  })

  it('catches render errors and shows fallback UI', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="test">
        <BombComponent />
      </ErrorBoundary>
    )
    // Should NOT see the thrown content
    expect(screen.queryByText('Safe content')).not.toBeInTheDocument()
    // Should see some kind of error recovery UI
    expect(screen.getByText(/something went wrong/i) || screen.getByText(/error/i)).toBeTruthy()
  })

  it('shows the error message to help debugging', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="test">
        <BombComponent />
      </ErrorBoundary>
    )
    expect(screen.getByText(/component exploded/i)).toBeInTheDocument()
  })

  it('includes the section name in error output', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="sidebar">
        <BombComponent />
      </ErrorBoundary>
    )
    // The error UI should mention which section crashed
    expect(screen.getByText(/sidebar/i)).toBeInTheDocument()
  })

  it('provides a "Try Again" button that resets the error state', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')

    let shouldThrow = true
    function MaybeExplode() {
      if (shouldThrow) throw new Error('Boom')
      return <div>Recovered</div>
    }

    const { rerender } = render(
      <ErrorBoundary name="test">
        <MaybeExplode />
      </ErrorBoundary>
    )

    // Should be in error state
    const retryBtn = screen.getByRole('button', { name: /try again/i })
    expect(retryBtn).toBeInTheDocument()

    // Fix the underlying issue, then click retry
    shouldThrow = false
    fireEvent.click(retryBtn)

    // Should re-render children successfully
    expect(screen.getByText('Recovered')).toBeInTheDocument()
  })

  it('provides a "Reload" button', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="test">
        <BombComponent />
      </ErrorBoundary>
    )
    expect(screen.getByRole('button', { name: /reload/i })).toBeInTheDocument()
  })

  it('calls console.error with the caught error for debugging', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="test-section">
        <BombComponent />
      </ErrorBoundary>
    )
    // React calls console.error internally for error boundaries
    expect(console.error).toHaveBeenCalled()
  })

  it('accepts a custom fallback prop', async () => {
    const { ErrorBoundary } = await import('../src/renderer/components/ErrorBoundary')
    render(
      <ErrorBoundary name="test" fallback={<div>Custom fallback</div>}>
        <BombComponent />
      </ErrorBoundary>
    )
    expect(screen.getByText('Custom fallback')).toBeInTheDocument()
  })
})

// ── App-level integration: sections isolated ──

describe('App error isolation', () => {
  const originalError = console.error
  beforeEach(() => {
    console.error = vi.fn()
  })
  afterEach(() => {
    console.error = originalError
  })

  it('App.tsx wraps Sidebar in an ErrorBoundary', async () => {
    // Read the source and verify the pattern exists
    const fs = await import('fs')
    const appSource = fs.readFileSync('src/renderer/App.tsx', 'utf-8')
    expect(appSource).toContain('ErrorBoundary')
    // Sidebar should be inside an error boundary
    const sidebarBoundary = appSource.match(/ErrorBoundary[^>]*name=["']sidebar["'][^>]*>[\s\S]*?<Sidebar/m)
      || appSource.match(/<ErrorBoundary[^>]*>[\s\S]*?<Sidebar/m)
    expect(sidebarBoundary).toBeTruthy()
  })

  it('App.tsx wraps ConversationPane in an ErrorBoundary', async () => {
    const fs = await import('fs')
    const appSource = fs.readFileSync('src/renderer/App.tsx', 'utf-8')
    const convBoundary = appSource.match(/ErrorBoundary[^>]*>[\s\S]*?<ConversationPane/m)
    expect(convBoundary).toBeTruthy()
  })

  it('App.tsx wraps ArtifactPane in an ErrorBoundary', async () => {
    const fs = await import('fs')
    const appSource = fs.readFileSync('src/renderer/App.tsx', 'utf-8')
    const artBoundary = appSource.match(/ErrorBoundary[^>]*>[\s\S]*?<ArtifactPane/m)
    expect(artBoundary).toBeTruthy()
  })

  it('App.tsx wraps Dashboard in an ErrorBoundary', async () => {
    const fs = await import('fs')
    const appSource = fs.readFileSync('src/renderer/App.tsx', 'utf-8')
    const dashBoundary = appSource.match(/ErrorBoundary[^>]*>[\s\S]*?<Dashboard/m)
    expect(dashBoundary).toBeTruthy()
  })

  it('App.tsx has a top-level ErrorBoundary wrapping the entire app', async () => {
    const fs = await import('fs')
    const appSource = fs.readFileSync('src/renderer/App.tsx', 'utf-8')
    // Should have at least one ErrorBoundary near the outermost return
    const lines = appSource.split('\n')
    const returnIdx = lines.findIndex(l => l.includes('return ('))
    const afterReturn = lines.slice(returnIdx).join('\n')
    expect(afterReturn).toContain('ErrorBoundary')
  })
})
