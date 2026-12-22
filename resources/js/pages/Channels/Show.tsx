import { useEffect, useMemo, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { Bell, Lock, Mail, Plus, Settings, Users, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Head } from '@inertiajs/react'
import { AppShell } from '@/components/layout/AppShell'
import { RoomRail } from '@/components/layout/RoomRail'
import { ChannelSidebar } from '@/components/layout/ChannelSidebar'
import { MemberList } from '@/components/layout/MemberList'
import { ChannelPermissionsPanel } from '@/components/layout/ChannelPermissionsPanel'
import { ChannelNotificationPreferencesPanel } from '@/components/layout/ChannelNotificationPreferencesPanel'
import { CreateChannelPanel } from '@/components/layout/CreateChannelPanel'
import { InvitePanel } from '@/components/layout/InvitePanel'
import { RoomSettingsPanel } from '@/components/layout/RoomSettingsPanel'
import { SidebarToggleButton } from '@/components/layout/SidebarToggleButton'
import { useChannelFocus } from '@/hooks/useChannelFocus'
import { useLayoutBreakpoints } from '@/hooks/useBreakpoint'
import { useMarkRead } from '@/hooks/useMarkRead'
import { ChannelCapabilityProvider } from '@/hooks/useRequireCapability'
import { useChannels, useUI } from '@/stores'
import { channelTypeDescriptor, isTextCapableChannelType } from '@/services/channelTypes'
import type { ChannelPageProps, MainView } from '@/types'

const VIEW_ICONS: Partial<Record<MainView['type'], LucideIcon>> = {
    'create-channel': Plus, invite: Mail, 'room-settings': Settings,
}
const VIEW_LABELS = { 'create-channel': 'Create channel', invite: 'Invite people', 'room-settings': 'Room settings' }

export default function ChannelShow({
    auth, rooms, room, channel: initialChannel, capabilities, members, messages: initial, highlight_message_id, creatable_channel_types,
    can_manage_roles, can_manage_channels, can_manage_channel_visibility, can_manage_members, can_ban_members, can_manage_room, can_delete_room,
    can_manage_notification_defaults,
    can_reapply_ceiling,
    can_manage_emojis, custom_emojis,
    recentCustomStatuses,
    pushEnabled,
}: ChannelPageProps) {
    const [channel, setChannel] = useState(initialChannel)
    const [mainView, setMainView] = useState<MainView>({ type: 'channel' })
    const [visibilityOpen, setVisibilityOpen] = useState(false)
    const [notificationsOpen, setNotificationsOpen] = useState(false)
    const headerRef = useRef<HTMLDivElement>(null)

    const memberNames = useMemo(() => {
        const map: Record<string, string> = {}
        for (const member of members) {
            if (member.user?.username) map[member.user.username] = member.user.display_name
        }
        return map
    }, [members])

    // name → image_url, built once per custom_emojis change — see
    // docs/message-formatting.md's `:name:` token. Threaded alongside the
    // raw list (for the emoji picker) down to every MessageContent.
    const customEmojiMap = useMemo(() => {
        const map = new Map<string, string>()
        for (const emoji of custom_emojis) map.set(emoji.name, emoji.image_url)
        return map
    }, [custom_emojis])

    const mentionables = useMemo(() => {
        return members
            .filter((member) => member.user?.username)
            .map((member) => ({ username: member.user!.username, displayName: member.user!.display_name }))
    }, [members])

    // The lock button opens one panel covering two independent abilities —
    // channel rename/reorder/delete (ManageChannels) and visibility/permission
    // overrides (ManageChannelVisibility) — so either one on its own is enough
    // to have something to show.
    const canOpenChannelSettings = can_manage_channel_visibility || can_manage_channels

    const isTextCapable = isTextCapableChannelType(channel.type)
    const descriptor = channelTypeDescriptor(channel.type)
    const ChannelIcon = descriptor.icon
    const ViewIcon = VIEW_ICONS[mainView.type]
    const Content = descriptor.Content

    const { memberListOpen, toggleMemberList, setLeftSidebarOpen } = useUI()
    const { leftSidebarInline } = useLayoutBreakpoints()

    // A sidebar affordance that only swaps `mainView` (+ Add channel,
    // Invite people, Room settings) doesn't navigate, so AppShell's
    // navigate-closes-the-drawer handling never fires — close it ourselves
    // when it's a drawer, since the panel it opens renders in the main pane
    // underneath it.
    const closeDrawerThen = (fn: () => void) => () => {
        if (!leftSidebarInline) setLeftSidebarOpen(false)
        fn()
    }
    const { addChannel } = useChannels()
    const channelName = useChannels((s) => s.channels[room.id]?.find((c) => c.id === channel.id)?.name ?? channel.name)

    useChannelFocus(isTextCapable ? channel.id : null)
    useMarkRead('channel', isTextCapable ? channel.id : null)

    const showChannel = () => setMainView({ type: 'channel' })

    // Click-outside-to-close for the inline visibility/notifications panels
    // below — both are a normal block in the document flow (not a Radix
    // Popover/Portal), so there's no built-in dismiss-on-outside-click to
    // lean on.
    useEffect(() => {
        if (!visibilityOpen && !notificationsOpen) return

        const handleClick = (e: MouseEvent) => {
            if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
                setVisibilityOpen(false)
                setNotificationsOpen(false)
            }
        }

        document.addEventListener('mousedown', handleClick)
        return () => document.removeEventListener('mousedown', handleClick)
    }, [visibilityOpen, notificationsOpen])

    // Both panels only have a header to attach to on the 'channel' view —
    // collapse them when swapping to one of the other mainView panels.
    useEffect(() => {
        if (mainView.type !== 'channel') {
            setVisibilityOpen(false)
            setNotificationsOpen(false)
        }
    }, [mainView.type])

    return (
        <>
            <Head title={channelName} />

            <AppShell
                roomRail={<RoomRail rooms={rooms} currentUserId={auth.user.id} activeRoomId={room.id} />}
                sidebar={
                    <ChannelSidebar
                        room={room}
                        channels={room.channels ?? []}
                        activeChannelId={channel.id}
                        activeView={mainView}
                        currentUser={auth.user}
                        recentCustomStatuses={recentCustomStatuses}
                        creatableChannelTypes={creatable_channel_types}
                        onSelectCreateChannel={closeDrawerThen(() => setMainView({ type: 'create-channel' }))}
                        onSelectInvite={closeDrawerThen(() => setMainView({ type: 'invite' }))}
                        onSelectRoomSettings={closeDrawerThen(() => setMainView({ type: 'room-settings' }))}
                    />
                }
                rightPanel={
                    memberListOpen && (
                        <MemberList
                            members={members}
                            roomId={room.id}
                            currentUserId={auth.user.id}
                            canManageMembers={can_manage_members}
                            canBanMembers={can_ban_members}
                        />
                    )
                }
            >
                {mainView.type === 'channel' ? (
                    <div ref={headerRef} className="relative border-b border-third flex-shrink-0">
                        <header className="h-12 px-4 flex items-center gap-3">
                            {!leftSidebarInline && <SidebarToggleButton />}
                            <ChannelIcon className="w-5 h-5 flex-shrink-0 text-text-muted" />
                            <span className="font-semibold text-text-primary">{channelName}</span>

                            {channel.topic && (
                                <>
                                    <span className="w-px h-4 bg-sixth" />
                                    <span className="text-sm text-text-muted truncate">{channel.topic}</span>
                                </>
                            )}

                            {canOpenChannelSettings && (
                                <button
                                    onClick={() => {
                                        setNotificationsOpen(false)
                                        setVisibilityOpen((open) => !open)
                                    }}
                                    className={clsx(
                                        'p-1.5 rounded transition-colors duration-100',
                                        visibilityOpen
                                            ? 'bg-sixth text-text-primary'
                                            : 'text-text-muted hover:text-text-primary hover:bg-fifth',
                                    )}
                                    title="Channel settings"
                                >
                                    <Lock className="w-4 h-4" />
                                </button>
                            )}

                            {isTextCapable && (
                                <button
                                    onClick={() => {
                                        setVisibilityOpen(false)
                                        setNotificationsOpen((open) => !open)
                                    }}
                                    className={clsx(
                                        'p-1.5 rounded transition-colors duration-100',
                                        notificationsOpen
                                            ? 'bg-sixth text-text-primary'
                                            : 'text-text-muted hover:text-text-primary hover:bg-fifth',
                                    )}
                                    title="Notifications for this channel"
                                >
                                    <Bell className="w-4 h-4" />
                                </button>
                            )}

                            <button
                                onClick={toggleMemberList}
                                className="ml-auto p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-fifth"
                                title="Toggle member list"
                            >
                                <Users className="w-4 h-4" />
                            </button>
                        </header>

                        {visibilityOpen && (
                            <div className="absolute top-full left-0 right-0 z-20 shadow-lg">
                                <ChannelPermissionsPanel
                                    channel={channel}
                                    roomRoles={room.roles ?? []}
                                    canManageVisibility={can_manage_channel_visibility}
                                    canManageChannel={can_manage_channels}
                                    onUpdated={setChannel}
                                    onClose={() => setVisibilityOpen(false)}
                                />
                            </div>
                        )}

                        {notificationsOpen && (
                            <div className="absolute top-full left-0 right-0 z-20 shadow-lg">
                                <ChannelNotificationPreferencesPanel
                                    channelId={channel.id}
                                    pushEnabled={pushEnabled}
                                    onClose={() => setNotificationsOpen(false)}
                                />
                            </div>
                        )}
                    </div>
                ) : (
                    <header className="h-12 px-4 flex items-center gap-3 border-b border-third flex-shrink-0">
                        {!leftSidebarInline && <SidebarToggleButton />}
                        {ViewIcon && <ViewIcon className="w-5 h-5 flex-shrink-0 text-text-muted" />}
                        <span className="font-semibold text-text-primary">
                            {VIEW_LABELS[mainView.type]}
                        </span>

                        <button
                            onClick={showChannel}
                            className="ml-auto p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-fifth"
                            title={`Back to ${channelName}`}
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </header>
                )}

                {mainView.type === 'channel' && (
                    Content ? (
                        <ChannelCapabilityProvider capabilities={capabilities}>
                            <Content
                                channel={channel}
                                currentUser={auth.user}
                                initialMessages={initial}
                                initialHighlightMessageId={highlight_message_id}
                                memberNames={memberNames}
                                selfUsername={auth.user.username}
                                mentionables={mentionables}
                                customEmojiMap={customEmojiMap}
                                customEmojis={custom_emojis}
                            />
                        </ChannelCapabilityProvider>
                    ) : (
                        <div className="flex-1 flex items-center justify-center text-text-muted text-sm">
                            This channel type has no features enabled.
                        </div>
                    )
                )}
                {mainView.type === 'create-channel' && (
                    <CreateChannelPanel
                        room={room}
                        creatableTypes={creatable_channel_types}
                        onClose={showChannel}
                        onCreated={(created) => {
                            addChannel(room.id, created)
                            showChannel()
                        }}
                    />
                )}
                {mainView.type === 'invite' && <InvitePanel room={room} onClose={showChannel} />}
                {mainView.type === 'room-settings' && (
                    <RoomSettingsPanel
                        room={room}
                        currentUserId={auth.user.id}
                        canManageRoom={can_manage_room}
                        canDeleteRoom={can_delete_room}
                        canReapplyCeiling={can_reapply_ceiling}
                        canManageRoles={can_manage_roles}
                        canBanMembers={can_ban_members}
                        canManageNotificationDefaults={can_manage_notification_defaults}
                        canManageEmojis={can_manage_emojis}
                        customEmojis={custom_emojis}
                        pushEnabled={pushEnabled}
                    />
                )}
            </AppShell>
        </>
    )
}
