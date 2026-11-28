import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { router } from '@inertiajs/react'
import { useLayoutBreakpoints } from '@/hooks/useBreakpoint'
import { useEdgeSwipe } from '@/hooks/useEdgeSwipe'
import { useUI } from '@/stores'

interface AppShellProps {
    roomRail: ReactNode
    sidebar: ReactNode
    children: ReactNode
    rightPanel?: ReactNode
    wrapMain?: boolean
}

/**
 * Drawer overlay for the left sidebar / right panel below `lg`. Anchored
 * below the room rail so it never covers it; backdrop click + Escape close.
 */
function Drawer({ side, onClose, children }: { side: 'left' | 'right'; onClose: () => void; children: ReactNode }) {
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', handleKeyDown)
        return () => document.removeEventListener('keydown', handleKeyDown)
    }, [onClose])

    return (
        <>
            <div className="fixed inset-0 top-room-rail z-30 bg-black/60" onClick={onClose} />
            <div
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

    useEdgeSwipe({
        enabled: !leftSidebarInline || !memberListInline,
        leftOpen: showLeftDrawer,
        rightOpen: showRightDrawer,
        onOpenLeft: () => setLeftSidebarOpen(true),
        onOpenRight: () => {
            if (rightPanel) setMemberListOpen(true)
        },
        onCloseLeft: () => setLeftSidebarOpen(false),
        onCloseRight: () => setMemberListOpen(false),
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

            {showLeftDrawer && (
                <Drawer side="left" onClose={() => setLeftSidebarOpen(false)}>
                    {sidebar}
                </Drawer>
            )}

            {showRightDrawer && (
                <Drawer side="right" onClose={() => setMemberListOpen(false)}>
                    {rightPanel}
                </Drawer>
            )}
        </div>
    )
}
