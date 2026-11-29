import { useEffect, useMemo } from 'react'
import { clsx } from 'clsx'
import { Plus, Settings, UserPlus } from 'lucide-react'
import { Link } from '@inertiajs/react'
import { UserPanel } from './UserPanel'
import { channelTypeDescriptor, orderedTypesIn } from '@/services/channelTypes'
import { useChannels, useUnread } from '@/stores'
import type { Channel, MainView, RecentCustomStatus, Room, User } from '@/types'

interface Props {
    room: Room
    channels: Channel[]
    activeChannelId: string
    activeView: MainView
    currentUser: User
    recentCustomStatuses: RecentCustomStatus[]
    creatableChannelTypes?: string[]
    onSelectCreateChannel: () => void
    onSelectInvite: () => void
    onSelectRoomSettings: () => void
}

function DefaultChannelRow({ channel, active }: { channel: Channel; active: boolean }) {
    const descriptor = channelTypeDescriptor(channel.type)
    const Icon = descriptor.icon

    return (
        <Link
            href={`/channels/${channel.id}`}
            className={clsx(
                'flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors duration-100',
                active
                    ? 'bg-sixth text-text-primary'
                    : 'text-text-secondary hover:text-text-primary hover:bg-fifth',
            )}
        >
            <Icon className="w-4 h-4 flex-shrink-0 text-text-muted" />
            <span className="truncate">{channel.name}</span>
        </Link>
    )
}

export function ChannelSidebar({
    room, channels, activeChannelId, activeView, currentUser, recentCustomStatuses,
    creatableChannelTypes = [], onSelectCreateChannel, onSelectInvite,
    onSelectRoomSettings,
}: Props) {
    const list = useChannels((s) => s.channels[room.id] ?? channels)
    const { setChannels } = useChannels()
    const channelUnread = useUnread((s) => s.channelUnread)

    // app.tsx seeds useUnread from this same `channels` prop on every
    // navigation/reload (see its `syncUnread`), and keeps it live from
    // there via `.ChannelActivity`/the 'read' `.UserStateChanged` path —
    // see docs/unread-counts.md. Falling back to the prop covers the one
    // render before that seeding has run.
    const unreadById = useMemo(
        () => new Map(channels.map((c) => [c.id, channelUnread[c.id] ?? c.unread_count ?? 0])),
        [channels, channelUnread]
    )

    // Re-seed from the page's fresh `channels` prop on every navigation to
    // this room — app.tsx's app-level subscribeRooms() subscription (keyed
    // off the shared `rooms` prop, not this page) keeps it live from there.
    useEffect(() => {
        setChannels(room.id, channels)
    }, [room.id])

    return (
        <div className="w-sidebar-channel bg-second border-r-panel border-panel-border flex flex-col flex-shrink-0">
            <div className="h-12 px-4 flex items-center justify-between gap-2 border-b border-third flex-shrink-0">
                <span className="font-semibold text-text-primary truncate">{room.name}</span>
                <div className="flex items-center gap-1 flex-shrink-0">
                    {creatableChannelTypes.length > 0 && (
                        <button
                            onClick={onSelectCreateChannel}
                            title="Add channel"
                            className={clsx(
                                'p-1 rounded transition-colors duration-100',
                                activeView.type === 'create-channel'
                                    ? 'bg-sixth text-text-primary'
                                    : 'text-text-muted hover:text-text-primary',
                            )}
                        >
                            <Plus className="w-4 h-4" />
                        </button>
                    )}
                    <button
                        onClick={onSelectInvite}
                        title="Invite people"
                        className={clsx(
                            'p-1 rounded transition-colors duration-100',
                            activeView.type === 'invite'
                                ? 'bg-sixth text-text-primary'
                                : 'text-text-muted hover:text-text-primary',
                        )}
                    >
                        <UserPlus className="w-4 h-4" />
                    </button>
                    <button
                        onClick={onSelectRoomSettings}
                        title="Room settings"
                        className={clsx(
                            'p-1 rounded transition-colors duration-100',
                            activeView.type === 'room-settings'
                                ? 'bg-sixth text-text-primary'
                                : 'text-text-muted hover:text-text-primary',
                        )}
                    >
                        <Settings className="w-4 h-4" />
                    </button>
                </div>
            </div>

            <nav className="flex-1 min-h-0 overflow-y-auto p-2 select-none">
                {orderedTypesIn(list.map((c) => c.type)).map((type) => {
                    const group = list.filter((c) => c.type === type)
                    const descriptor = channelTypeDescriptor(type)
                    const SidebarItem = descriptor.SidebarItem

                    return (
                        <div key={type} className="mb-4">
                            <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                                {descriptor.label}
                            </p>

                            {group.map((c) => {
                                const active = activeView.type === 'channel' && c.id === activeChannelId
                                const unread = c.id === activeChannelId ? 0 : (unreadById.get(c.id) ?? 0)

                                return (
                                    <div key={c.id} className="group flex items-start gap-1">
                                        <div className={clsx('flex-1 min-w-0', unread > 0 && 'font-semibold [&_a]:text-text-primary')}>
                                            {SidebarItem ? (
                                                <SidebarItem channel={c} active={active} currentUser={currentUser} />
                                            ) : (
                                                <DefaultChannelRow channel={c} active={active} />
                                            )}
                                        </div>
                                        {unread > 0 && (
                                            <span
                                                aria-label={`${unread} unread`}
                                                className="mt-2 flex-shrink-0 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-xxs font-bold bg-danger text-inverse leading-none"
                                            >
                                                {unread > 99 ? '99+' : unread}
                                            </span>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )
                })}
            </nav>

            <UserPanel user={currentUser} recentCustomStatuses={recentCustomStatuses} />
        </div>
    )
}
