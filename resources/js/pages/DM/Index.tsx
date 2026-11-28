import { Head } from '@inertiajs/react'
import { AppShell } from '@/components/layout/AppShell'
import { RoomRail } from '@/components/layout/RoomRail'
import { DMSidebar } from '@/components/layout/DMSidebar'
import { NotificationFeed } from '@/components/messages/NotificationFeed'
import type { SharedProps } from '@/types'

export default function DMIndex({ auth, rooms, conversations, recentCustomStatuses }: SharedProps) {
    return (
        <>
            <Head title="Messages" />

            <AppShell
                roomRail={<RoomRail rooms={rooms} currentUserId={auth.user.id} />}
                sidebar={<DMSidebar conversations={conversations} currentUser={auth.user} recentCustomStatuses={recentCustomStatuses} />}
                wrapMain={false}
            >
                <NotificationFeed userId={auth.user.id} />
            </AppShell>
        </>
    )
}
