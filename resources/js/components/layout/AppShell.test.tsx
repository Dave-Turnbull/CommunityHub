import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { AppShell } from '@/components/layout/AppShell'
import { useUI } from '@/stores'

const navigateHandlers: Array<() => void> = []

vi.mock('@inertiajs/react', () => ({
    router: {
        on: (event: string, handler: () => void) => {
            if (event === 'navigate') navigateHandlers.push(handler)
            return () => {
                const i = navigateHandlers.indexOf(handler)
                if (i !== -1) navigateHandlers.splice(i, 1)
            }
        },
    },
}))

const breakpoints = {
    leftSidebarInline: true,
    memberListInline: true,
    memberListDefaultOpen: true,
}

let reducedMotion = false

vi.mock('@/hooks/useBreakpoint', () => ({
    useLayoutBreakpoints: () => breakpoints,
    useMediaQuery: () => reducedMotion,
}))

function setBreakpoints(next: Partial<typeof breakpoints>) {
    Object.assign(breakpoints, next)
}

describe('AppShell', () => {
    beforeEach(() => {
        setBreakpoints({ leftSidebarInline: true, memberListInline: true, memberListDefaultOpen: true })
        useUI.setState({ leftSidebarOpen: false, memberListOpen: true })
        navigateHandlers.length = 0
        reducedMotion = false
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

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

    describe('inline mode', () => {
        it('renders the sidebar inline with no drawer or backdrop', () => {
            setBreakpoints({ leftSidebarInline: true, memberListInline: true })
            useUI.setState({ leftSidebarOpen: true, memberListOpen: true })

            const { container } = render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />} rightPanel={<div data-testid="right-panel" />}>
                    <div />
                </AppShell>,
            )

            expect(screen.getByTestId('sidebar')).toBeInTheDocument()
            expect(screen.getByTestId('right-panel')).toBeInTheDocument()
            expect(container.querySelector('.bg-black')).toBeNull()
        })
    })

    describe('drawer mode', () => {
        it('hides the sidebar when closed, with no backdrop', () => {
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: false })

            const { container } = render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            expect(screen.queryByTestId('sidebar')).toBeNull()
            expect(container.querySelector('.bg-black')).toBeNull()
        })

        it('renders the sidebar as a drawer with a backdrop when open', () => {
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            const { container } = render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            expect(screen.getByTestId('sidebar')).toBeInTheDocument()
            expect(container.querySelector('.bg-black')).toBeInTheDocument()
        })

        it('closes the drawer on backdrop click', () => {
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            const { container } = render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            fireEvent.click(container.querySelector('.bg-black')!)
            expect(useUI.getState().leftSidebarOpen).toBe(false)
        })

        it('closes the drawer on Escape', () => {
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            fireEvent.keyDown(document, { key: 'Escape' })
            expect(useUI.getState().leftSidebarOpen).toBe(false)
        })

        it('makes the drawer content stretch to full height, not just its own content size', () => {
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            const wrapper = screen.getByTestId('sidebar').parentElement as HTMLElement
            expect(wrapper).toHaveClass('h-full', 'flex')
            expect(wrapper).not.toHaveClass('flex-col')
        })

        it('renders the member list as a right drawer when not inline', () => {
            setBreakpoints({ memberListInline: false })
            useUI.setState({ memberListOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div />} rightPanel={<div data-testid="right-panel" />}>
                    <div />
                </AppShell>,
            )

            expect(screen.getByTestId('right-panel')).toBeInTheDocument()
        })
    })

    describe('member list default-open initialization', () => {
        it('opens the member list at the desktop breakpoint on mount, overriding stale closed state', () => {
            setBreakpoints({ memberListInline: true, memberListDefaultOpen: true })
            useUI.setState({ memberListOpen: false })

            render(
                <AppShell roomRail={<div />} sidebar={<div />} rightPanel={<div data-testid="right-panel" />}>
                    <div />
                </AppShell>,
            )

            expect(useUI.getState().memberListOpen).toBe(true)
        })

        it('closes the member list at the middle breakpoint on mount, overriding stale open state', () => {
            setBreakpoints({ memberListInline: true, memberListDefaultOpen: false })
            useUI.setState({ memberListOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div />} rightPanel={<div data-testid="right-panel" />}>
                    <div />
                </AppShell>,
            )

            expect(useUI.getState().memberListOpen).toBe(false)
        })
    })

    describe('navigation', () => {
        it('closes the left drawer on an Inertia navigate event', () => {
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            expect(useUI.getState().leftSidebarOpen).toBe(true)
            navigateHandlers.forEach((handler) => handler())
            expect(useUI.getState().leftSidebarOpen).toBe(false)
        })

        it('closes the right (member list) drawer on an Inertia navigate event', () => {
            setBreakpoints({ leftSidebarInline: true, memberListInline: false })
            useUI.setState({ leftSidebarOpen: false, memberListOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div />} rightPanel={<div data-testid="right-panel" />}>
                    <div />
                </AppShell>,
            )

            expect(useUI.getState().memberListOpen).toBe(true)
            navigateHandlers.forEach((handler) => handler())
            expect(useUI.getState().memberListOpen).toBe(false)
        })

        it('leaves an inline member list untouched on navigate', () => {
            setBreakpoints({ leftSidebarInline: false, memberListInline: true })
            useUI.setState({ leftSidebarOpen: true, memberListOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div />} rightPanel={<div data-testid="right-panel" />}>
                    <div />
                </AppShell>,
            )

            navigateHandlers.forEach((handler) => handler())
            expect(useUI.getState().leftSidebarOpen).toBe(false)
            expect(useUI.getState().memberListOpen).toBe(true)
        })
    })

    describe('close animation', () => {
        it('keeps the drawer mounted through its exit animation, then removes it', () => {
            vi.useFakeTimers()
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            const { container } = render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            fireEvent.click(container.querySelector('.bg-black')!)
            expect(useUI.getState().leftSidebarOpen).toBe(false)
            expect(screen.getByTestId('sidebar')).toBeInTheDocument()

            act(() => {
                vi.advanceTimersByTime(300)
            })
            expect(screen.queryByTestId('sidebar')).toBeNull()
            vi.useRealTimers()
        })

        it('removes the drawer instantly under reduced motion', () => {
            vi.useFakeTimers()
            reducedMotion = true
            setBreakpoints({ leftSidebarInline: false })
            useUI.setState({ leftSidebarOpen: true })

            render(
                <AppShell roomRail={<div />} sidebar={<div data-testid="sidebar" />}>
                    <div />
                </AppShell>,
            )

            act(() => {
                useUI.setState({ leftSidebarOpen: false })
            })
            act(() => {
                vi.advanceTimersByTime(0)
            })
            expect(screen.queryByTestId('sidebar')).toBeNull()
            vi.useRealTimers()
        })
    })
})
