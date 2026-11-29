import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { router } from '@inertiajs/react'
import { useLayoutBreakpoints, useMediaQuery } from '@/hooks/useBreakpoint'
import { useEdgeSwipe } from '@/hooks/useEdgeSwipe'
import { useDrawerDrag, type DrawerDragController } from '@/hooks/useDrawerDrag'
import { useUI } from '@/stores'

interface AppShellProps {
    roomRail: ReactNode
    sidebar: ReactNode
    children: ReactNode
    rightPanel?: ReactNode
    wrapMain?: boolean
}

/**
 * Drawer overlay for the left sidebar / right panel below `md`. Anchored
 * below the room rail so it never covers it; backdrop click + Escape close.
 * Stays mounted through its exit animation and while being drag-followed —
 * `controller` (a `useDrawerDrag`) owns the actual transform/opacity.
 */
function Drawer({
    side,
    controller,
    onClose,
    children,
}: {
    side: 'left' | 'right'
    controller: DrawerDragController
    onClose: () => void
    children: ReactNode
}) {
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [onClose])

    return (
        <>
            <div ref={controller.backdropRef} className="fixed inset-0 top-room-rail z-30 bg-black" onClick={onClose} />
            <div
                ref={controller.panelRef}
                className={`fixed inset-y-0 top-room-rail z-40 shadow-lg ${side === 'left' ? 'left-0' : 'right-0'}`}
            >
                <div className="h-full flex">{children}</div>
            </div>
        </>
    )
}

export function AppShell({ roomRail, sidebar, children, rightPanel = null, wrapMain = true }: AppShellProps) {
    const { leftSidebarInline, memberListInline, memberListDefaultOpen } = useLayoutBreakpoints()
    const { leftSidebarOpen, setLeftSidebarOpen, memberListOpen, setMemberListOpen } = useUI()

    const prevLeftInline = useRef(leftSidebarInline)
    const prevMemberListDefaultOpen = useRef<boolean | null>(null)

    useEffect(() => {
        if (leftSidebarInline && !prevLeftInline.current) {
            setLeftSidebarOpen(false)
        }
        prevLeftInline.current = leftSidebarInline
    }, [leftSidebarInline, setLeftSidebarOpen])

    useEffect(() => {
        if (prevMemberListDefaultOpen.current === null) {
            setMemberListOpen(memberListDefaultOpen)
        } else if (memberListDefaultOpen !== prevMemberListDefaultOpen.current) {
            setMemberListOpen(memberListDefaultOpen)
        }
        prevMemberListDefaultOpen.current = memberListDefaultOpen
    }, [memberListDefaultOpen, setMemberListOpen])

    useEffect(() => {
        return router.on('navigate', () => {
            if (!leftSidebarInline) setLeftSidebarOpen(false)
            if (!memberListInline) setMemberListOpen(false)
        })
    }, [leftSidebarInline, memberListInline, setLeftSidebarOpen, setMemberListOpen])

    const showLeftDrawer = !leftSidebarInline && leftSidebarOpen
    const showRightDrawer = !memberListInline && memberListOpen && !!rightPanel

    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

    const leftDrawerDrag = useDrawerDrag({
        side: 'left',
        open: showLeftDrawer,
        reducedMotion,
        onOpenChange: setLeftSidebarOpen,
    })
    const rightDrawerDrag = useDrawerDrag({
        side: 'right',
        open: showRightDrawer,
        reducedMotion,
        onOpenChange: (next) => {
            if (rightPanel) setMemberListOpen(next)
        },
    })

    useEdgeSwipe({
        enabled: !leftSidebarInline || !memberListInline,
        leftOpen: showLeftDrawer,
        rightOpen: showRightDrawer,
        leftDrag: leftDrawerDrag,
        rightDrag: rightDrawerDrag,
    })

    return (
        <div className="flex flex-col h-screen">
            {roomRail}

            <div className="flex flex-1 min-h-0">
                {leftSidebarInline && sidebar}

                {wrapMain ? (
                    <main className="flex-1 flex flex-col bg-primary min-w-0">{children}</main>
                ) : (
                    children
                )}

                {memberListInline && rightPanel}
            </div>

            {!leftSidebarInline && leftDrawerDrag.mounted && (
                <Drawer side="left" controller={leftDrawerDrag} onClose={() => setLeftSidebarOpen(false)}>
                    {sidebar}
                </Drawer>
            )}

            {!memberListInline && rightDrawerDrag.mounted && rightPanel && (
                <Drawer side="right" controller={rightDrawerDrag} onClose={() => setMemberListOpen(false)}>
                    {rightPanel}
                </Drawer>
            )}
        </div>
    )
}
