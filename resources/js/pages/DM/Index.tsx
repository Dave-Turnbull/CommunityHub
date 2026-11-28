import { Head } from '@inertiajs/react'
import { AppShell } from '@/components/layout/AppShell'
import { RoomRail } from '@/components/layout/RoomRail'
import { DMSidebar } from '@/components/layout/DMSidebar'
import { SidebarToggleButton } from '@/components/layout/SidebarToggleButton'
import { NotificationFeed } from '@/components/messages/NotificationFeed'
import { useLayoutBreakpoints } from '@/hooks/useBreakpoint'
import type { SharedProps } from '@/types'

export default function DMIndex({ auth, rooms, conversations, recentCustomStatuses }: SharedProps) {
    const { leftSidebarInline } = useLayoutBreakpoints()

    return (
        <>
            <Head title="Messages" />

            <AppShell
                roomRail={<RoomRail rooms={rooms} currentUserId={auth.user.id} />}
                sidebar={<DMSidebar conversations={conversations} currentUser={auth.user} recentCustomStatuses={recentCustomStatuses} />}
                wrapMain={false}
            >
                <div className="flex-1 flex flex-col min-h-0 min-w-0">
                    {!leftSidebarInline && (
                        <div className="h-12 px-4 flex items-center border-b border-third flex-shrink-0">
                            <SidebarToggleButton />
                        </div>
                    )}
                    <NotificationFeed userId={auth.user.id} />
                </div>
            </AppShell>
        </>
    )
}
