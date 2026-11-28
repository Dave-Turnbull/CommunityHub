import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AppShell } from '@/components/layout/AppShell'

describe('AppShell', () => {
    it('renders the roomRail, sidebar, and children slots', () => {
        render(
            <AppShell
                roomRail={<div data-testid="room-rail" />}
                sidebar={<div data-testid="sidebar" />}
            >
                <div data-testid="content" />
            </AppShell>,
        )

        expect(screen.getByTestId('room-rail')).toBeInTheDocument()
        expect(screen.getByTestId('sidebar')).toBeInTheDocument()
        expect(screen.getByTestId('content')).toBeInTheDocument()
    })

    it('wraps children in a main element by default', () => {
        render(
            <AppShell roomRail={<div />} sidebar={<div />}>
                <div data-testid="content" />
            </AppShell>,
        )

        expect(screen.getByTestId('content').closest('main')).toHaveClass('flex-1', 'flex', 'flex-col', 'bg-primary', 'min-w-0')
    })

    it('skips the main wrapper when wrapMain is false', () => {
        render(
            <AppShell roomRail={<div />} sidebar={<div />} wrapMain={false}>
                <div data-testid="content" />
            </AppShell>,
        )

        expect(screen.getByTestId('content').closest('main')).toBeNull()
    })

    it('renders the rightPanel slot when provided', () => {
        render(
            <AppShell roomRail={<div />} sidebar={<div />} rightPanel={<div data-testid="right-panel" />}>
                <div />
            </AppShell>,
        )

        expect(screen.getByTestId('right-panel')).toBeInTheDocument()
    })

    it('omits the rightPanel slot when not provided', () => {
        const { container } = render(
            <AppShell roomRail={<div />} sidebar={<div />}>
                <div />
            </AppShell>,
        )

        expect(container.querySelector('[data-testid="right-panel"]')).toBeNull()
    })

    it('applies the expected wrapper classes', () => {
        const { container } = render(
            <AppShell roomRail={<div />} sidebar={<div />}>
                <div />
            </AppShell>,
        )

        const outer = container.firstChild as HTMLElement
        expect(outer).toHaveClass('flex', 'flex-col', 'h-screen')
        expect(outer.children[1]).toHaveClass('flex', 'flex-1', 'min-h-0')
    })
})
