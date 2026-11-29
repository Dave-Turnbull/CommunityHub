import { useEffect, useMemo } from 'react'
import { clsx } from 'clsx'
import { Link } from '@inertiajs/react'
import { UserPanel } from './UserPanel'
import { channelTypeDescriptor, orderedTypesIn } from '@/services/channelTypes'
import { subscribeRoomChannels } from '@/services/echo'
import { useChannels } from '@/stores'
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
            <span className="text-text-muted">{descriptor.icon}</span>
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

    // Read from the page's own `channels` prop, not the store: the store only
    // catches up after mount and would flash the previous page's counts.
    const unreadById = useMemo(() => new Map(channels.map((c) => [c.id, c.unread_count ?? 0])), [channels])

    // Re-seed from the page's fresh `channels` prop on every navigation to
    // this room, then let subscribeRoomChannels() keep it live from there.
    useEffect(() => {
        setChannels(room.id, channels)
    }, [room.id])

    useEffect(() => subscribeRoomChannels(room.id), [room.id])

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
                                'p-1 rounded text-lg leading-none transition-colors duration-100',
                                activeView.type === 'create-channel'
                                    ? 'bg-sixth text-text-primary'
                                    : 'text-text-muted hover:text-text-primary',
                            )}
                        >
                            +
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
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                            <path d="M11 4a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM3 15.5c0-2.5 2.5-4 5-4s5 1.5 5 4v.5H3v-.5ZM15.5 7v2h2v1.5h-2v2H14v-2h-2V9h2V7h1.5Z" />
                        </svg>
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
                        ⚙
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
