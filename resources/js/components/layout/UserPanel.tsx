import { Avatar } from '@/components/ui/Avatar'
import { UserStatusPopover } from './UserStatusPopover'
import { resolvePresence, usePresence } from '@/stores'
import type { RecentCustomStatus, User } from '@/types'

export function UserPanel({ user, recentCustomStatuses }: { user: User; recentCustomStatuses: RecentCustomStatus[] }) {
    const statuses = usePresence((s) => s.statuses)
    const rosterLoaded = usePresence((s) => s.rosterLoaded)
    // self=true — this is always the viewer's own panel, so a missing live
    // entry falls back to the seeded prop rather than rendering offline.
    const resolved = resolvePresence(
        statuses,
        rosterLoaded,
        user.id,
        { status: user.status, customStatus: user.custom_status ?? null, customStatusColor: user.custom_status_color ?? null },
        true,
    )
    const status = resolved.status
    const customStatus = resolved.customStatus
    const label = status === 'custom' ? customStatus : null

    return (
        <UserStatusPopover
            user={user}
            recentCustomStatuses={recentCustomStatuses}
            trigger={
                <button className="w-full flex items-center gap-2 px-2 py-2 bg-third border-t-panel border-panel-border flex-shrink-0 text-left">
                    <Avatar user={user} size="sm" showStatus self />

                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-text-primary truncate leading-tight">
                            {user.display_name}
                        </p>
                        <p className="text-[11px] text-text-muted truncate leading-tight">
                            {label ?? `@${user.username}`}
                        </p>
                    </div>
                </button>
            }
        />
    )
}
