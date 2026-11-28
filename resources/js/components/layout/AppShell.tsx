import type { ReactNode } from 'react'

interface AppShellProps {
    roomRail: ReactNode
    sidebar: ReactNode
    children: ReactNode
    rightPanel?: ReactNode
    wrapMain?: boolean
}

export function AppShell({ roomRail, sidebar, children, rightPanel = null, wrapMain = true }: AppShellProps) {
    return (
        <div className="flex flex-col h-screen">
            {roomRail}

            <div className="flex flex-1 min-h-0">
                {sidebar}

                {wrapMain ? (
                    <main className="flex-1 flex flex-col bg-primary min-w-0">{children}</main>
                ) : (
                    children
                )}

                {rightPanel}
            </div>
        </div>
    )
}
