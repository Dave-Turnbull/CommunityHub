import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { forwardRef } from 'react'
import type { ReactNode } from 'react'
import ChannelShow from '@/pages/Channels/Show'
import { useUI } from '@/stores'
import { useRequireCapability } from '@/hooks/useRequireCapability'
import type { Channel, ChannelPageProps, Room, User } from '@/types'

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    Link: forwardRef<HTMLAnchorElement, { href: string; className?: string; children: ReactNode }>(
        ({ href, className, children }, ref) => (
            <a href={href} className={className} onClick={(e) => e.preventDefault()} ref={ref}>
                {children}
            </a>
        ),
    ),
    router: { on: () => () => {}, visit: vi.fn() },
}))

const breakpoints = { leftSidebarInline: false, memberListInline: true, memberListDefaultOpen: true }

vi.mock('@/hooks/useBreakpoint', () => ({
    useLayoutBreakpoints: () => breakpoints,
    useMediaQuery: () => false,
}))

vi.mock('@/services/api', () => ({
    focusChannel: vi.fn(),
    blurChannel: vi.fn(),
    markChannelRead: vi.fn(),
    markConversationRead: vi.fn(),
    updateChannel: vi.fn(),
    reorderChannels: vi.fn(),
    deleteChannel: vi.fn(),
}))

vi.mock('@/services/echo', () => ({
    subscribeRoomChannels: vi.fn(() => () => {}),
}))

vi.mock('@/services/channelTypes', () => ({
    channelTypeDescriptor: () => ({
        key: 'text', label: 'Message & Reply', icon: () => <span data-testid="channel-type-icon" />,
        order: 0, category: 'chat', description: '',
        isTextCapable: true,
        Content: () => {
            useRequireCapability('text.read', 'useTestContent')
            return <div data-testid="channel-content" />
        },
    }),
    isTextCapableChannelType: () => true,
    orderedTypesIn: (types: string[]) => [...new Set(types)],
}))

vi.mock('@/components/layout/MemberList', () => ({ MemberList: () => null }))
vi.mock('@/components/layout/ChannelPermissionsPanel', () => ({ ChannelPermissionsPanel: () => null }))
vi.mock('@/components/layout/ChannelNotificationPreferencesPanel', () => ({
    ChannelNotificationPreferencesPanel: () => <div data-testid="channel-notification-preferences-panel" />,
}))
vi.mock('@/components/layout/CreateChannelPanel', () => ({ CreateChannelPanel: () => null }))
vi.mock('@/components/layout/InvitePanel', () => ({ InvitePanel: () => null }))
vi.mock('@/components/layout/RoomSettingsPanel', () => ({ RoomSettingsPanel: () => <div data-testid="room-settings-panel" /> }))
vi.mock('@/components/layout/UserPanel', () => ({ UserPanel: () => null }))
vi.mock('@/components/layout/SidebarToggleButton', () => ({ SidebarToggleButton: () => null }))
vi.mock('@/components/layout/RoomRail', () => ({ RoomRail: () => null }))

const currentUser: User = { id: 'user-1', username: 'alice', display_name: 'Alice', avatar_url: null, status: 'online' }

const channel: Channel = {
    id: 'chan-1', room_id: 'room-1', name: 'general', type: 'text', topic: null, position: 0,
    voice_mode: 'auto', settings: null,
}

const room: Room = { id: 'room-1', name: 'Room', icon_url: null, channels: [channel], roles: [] } as unknown as Room

function baseProps(): ChannelPageProps {
    return {
        appName: 'CommunityHub',
        maxUploadSizeBytes: 100_000_000,
        auth: { user: currentUser },
        rooms: [room],
        conversations: [],
        recentCustomStatuses: [],
        registrationPaths: { manual: true, emailInvite: false, oauth: false },
        authentikEnabled: false,
    pushEnabled: false,
    vapidPublicKey: null,
        flash: {},
        room,
        channel,
        capabilities: ['text.read'],
        members: [],
        custom_emojis: [],
        messages: null,
        highlight_message_id: null,
        creatable_channel_types: [],
        can_manage_roles: true,
        can_manage_channels: false,
        can_manage_channel_visibility: false,
        can_manage_members: false,
        can_ban_members: false,
        can_manage_room: false,
        can_delete_room: false,
        can_manage_notification_defaults: false,
        can_reapply_ceiling: false,
        can_manage_emojis: false,
    }
}

describe('Channels/Show — drawer dismissal on mainView-swapping affordances', () => {
    beforeEach(() => {
        breakpoints.leftSidebarInline = false
        useUI.setState({ leftSidebarOpen: true, memberListOpen: true })
    })

    afterEach(() => {
        vi.clearAllMocks()
    })

    it('closes the left drawer when Room settings is selected while the sidebar is a drawer', async () => {
        const user = userEvent.setup()
        render(<ChannelShow {...baseProps()} />)

        await user.click(screen.getByTitle('Room settings'))

        expect(useUI.getState().leftSidebarOpen).toBe(false)
        expect(screen.getByTestId('room-settings-panel')).toBeInTheDocument()
    })

    it('does not touch the drawer state when the sidebar is already inline', async () => {
        breakpoints.leftSidebarInline = true
        const user = userEvent.setup()
        render(<ChannelShow {...baseProps()} />)

        await user.click(screen.getByTitle('Room settings'))

        expect(useUI.getState().leftSidebarOpen).toBe(true)
        expect(screen.getByTestId('room-settings-panel')).toBeInTheDocument()
    })

    it('opens the channel settings button on either channel permission, and on neither hides it', () => {
        const { unmount: a } = render(<ChannelShow {...baseProps()} />)
        expect(screen.queryByTitle('Channel settings')).not.toBeInTheDocument()
        a()

        const { unmount: b } = render(<ChannelShow {...baseProps()} can_manage_channel_visibility />)
        expect(screen.getByTitle('Channel settings')).toBeInTheDocument()
        b()

        render(<ChannelShow {...baseProps()} can_manage_channels />)
        expect(screen.getByTitle('Channel settings')).toBeInTheDocument()
    })

    it('has no separate roles view — room role management lives in the room settings panel', () => {
        render(<ChannelShow {...baseProps()} />)

        expect(screen.queryByTitle('Manage roles')).not.toBeInTheDocument()
    })
})

describe('Channels/Show — notification bell', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    it('shows the bell for a text channel and toggles the notification panel open and closed', async () => {
        const user = userEvent.setup()
        render(<ChannelShow {...baseProps()} />)

        const bell = screen.getByTitle('Notifications for this channel')
        expect(screen.queryByTestId('channel-notification-preferences-panel')).not.toBeInTheDocument()

        await user.click(bell)
        expect(screen.getByTestId('channel-notification-preferences-panel')).toBeInTheDocument()

        await user.click(bell)
        expect(screen.queryByTestId('channel-notification-preferences-panel')).not.toBeInTheDocument()
    })

    it('closes the notification panel when the channel settings (lock) button opens instead', async () => {
        const user = userEvent.setup()
        render(<ChannelShow {...baseProps()} can_manage_channels />)

        await user.click(screen.getByTitle('Notifications for this channel'))
        expect(screen.getByTestId('channel-notification-preferences-panel')).toBeInTheDocument()

        await user.click(screen.getByTitle('Channel settings'))
        expect(screen.queryByTestId('channel-notification-preferences-panel')).not.toBeInTheDocument()
    })
})

describe('Channels/Show — capability provider', () => {
    it('grants Content the capabilities from the page props', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})

        expect(() => render(<ChannelShow {...baseProps()} capabilities={['voice.join']} />)).toThrow(
            'useTestContent() requires the "text.read" capability',
        )

        vi.restoreAllMocks()
    })
})
