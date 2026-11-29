import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { forwardRef } from 'react'
import type { ReactNode } from 'react'
import { ChannelSidebar } from '@/components/layout/ChannelSidebar'
import { useChannels, useUnread, useVoiceRoster } from '@/stores'
import type { Channel, MainView, Room, User } from '@/types'

vi.mock('@/services/echo', () => ({
    subscribeRoomChannels: vi.fn(() => vi.fn()),
}))

vi.mock('@inertiajs/react', () => ({
    Link: forwardRef<HTMLAnchorElement, { href: string; className?: string; title?: string; children: ReactNode }>(
        ({ href, className, title, children }, ref) => (
            <a href={href} className={className} title={title} ref={ref}>{children}</a>
        )
    ),
    router: { visit: vi.fn() },
}))

vi.mock('@/services/voicePresence', () => ({
    rosterKey: (scopeType: string, scopeId: string) => `${scopeType}.${scopeId}`,
    subscribeVoiceRoster: vi.fn(() => ({ channel: {}, leave: vi.fn() })),
}))

const room: Room = {
    id: 'room-1', name: 'Cool Room', icon_url: null, owner_id: 'user-1', invite_code: 'abc123',
}

const user: User = {
    id: 'user-1', username: 'alice', display_name: 'Alice', avatar_url: null, status: 'online',
}

const channel = (overrides: Partial<Channel>): Channel => ({
    id: 'chan-1', room_id: 'room-1', name: 'general', type: 'text', topic: null, position: 0,
    voice_mode: 'auto', settings: null, ...overrides,
})

const channelView: MainView = { type: 'channel' }

const defaultProps = {
    currentUser: user,
    recentCustomStatuses: [],
    activeView: channelView,
    onSelectCreateChannel: vi.fn(),
    onSelectInvite: vi.fn(),
    onSelectRoomSettings: vi.fn(),
}

describe('ChannelSidebar', () => {
    beforeEach(() => {
        useVoiceRoster.setState({ rosters: {} })
        useChannels.setState({ channels: {} })
        useUnread.setState({ channelUnread: {}, conversationUnread: {} })
    })

    afterEach(() => {
        vi.clearAllMocks()
    })

    it('groups known types in announcement/text/voice order with their labels', () => {
        const channels: Channel[] = [
            channel({ id: 'c-voice', name: 'Voice Chat', type: 'voice' }),
            channel({ id: 'c-text', name: 'general', type: 'text' }),
            channel({ id: 'c-announce', name: 'news', type: 'announcement' }),
        ]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-text" {...defaultProps} />)

        const labels = screen.getAllByText(/Channels$|Announcements/).map((el) => el.textContent)
        expect(labels).toEqual(['Announcements', 'Text Channels', 'Voice Channels'])
    })

    it('still renders a channel of an unrecognized future type with an auto-generated label', () => {
        const channels: Channel[] = [
            channel({ id: 'c-drawing', name: 'Whiteboard', type: 'drawing' as Channel['type'] }),
        ]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-drawing" {...defaultProps} />)

        expect(screen.getByText('Drawing Channels')).toBeInTheDocument()
        expect(screen.getByText('Whiteboard')).toBeInTheDocument()
    })

    it('highlights the active channel link', () => {
        const channels: Channel[] = [channel({ id: 'c-text', name: 'general', type: 'text' })]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-text" {...defaultProps} />)

        expect(screen.getByText('general').closest('a')).toHaveClass('bg-sixth')
    })

    it('does not highlight the active channel link while another view (e.g. Room settings) is showing', () => {
        const channels: Channel[] = [channel({ id: 'c-text', name: 'general', type: 'text' })]

        render(
            <ChannelSidebar
                room={room} channels={channels} activeChannelId="c-text" {...defaultProps}
                activeView={{ type: 'room-settings' }}
            />
        )

        expect(screen.getByText('general').closest('a')).not.toHaveClass('bg-sixth')
    })

    it('shows who is currently in a voice channel below it, muted or not', () => {
        useVoiceRoster.getState().setRoster('channel.c-voice', [
            { userId: 'user-2', displayName: 'Bob', avatarUrl: null, muted: false },
            { userId: 'user-3', displayName: 'Carol', avatarUrl: null, muted: true },
        ])
        const channels: Channel[] = [channel({ id: 'c-voice', name: 'Voice Chat', type: 'voice' })]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-voice" {...defaultProps} />)

        expect(screen.getByText('Bob')).toBeInTheDocument()
        expect(screen.getByText('Carol')).toBeInTheDocument()
        expect(screen.getByLabelText('Muted')).toBeInTheDocument()
    })

    it('shows no participant list under an empty voice channel', () => {
        const channels: Channel[] = [channel({ id: 'c-voice', name: 'Voice Chat', type: 'voice' })]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-voice" {...defaultProps} />)

        expect(screen.queryByLabelText('Muted')).not.toBeInTheDocument()
    })

    it('hides the add-channel button by default', () => {
        render(<ChannelSidebar room={room} channels={[]} activeChannelId="" {...defaultProps} />)

        expect(screen.queryByTitle('Add channel')).not.toBeInTheDocument()
        expect(screen.queryByTitle('Manage roles')).not.toBeInTheDocument()
    })

    it('shows the add-channel button when creatableChannelTypes is non-empty', () => {
        render(
            <ChannelSidebar
                room={room} channels={[]} activeChannelId="" {...defaultProps}
                creatableChannelTypes={['text']}
            />
        )

        expect(screen.getByTitle('Add channel')).toBeInTheDocument()
    })

    it('hides the add-channel button when creatableChannelTypes is empty', () => {
        render(
            <ChannelSidebar
                room={room} channels={[]} activeChannelId="" {...defaultProps}
                creatableChannelTypes={[]}
            />
        )

        expect(screen.queryByTitle('Add channel')).not.toBeInTheDocument()
    })

    it('has no roles button — room role management lives in the room settings panel', () => {
        render(<ChannelSidebar room={room} channels={[]} activeChannelId="" {...defaultProps} />)

        expect(screen.queryByTitle('Manage roles')).not.toBeInTheDocument()
    })

    it('calls onSelectCreateChannel when the add-channel button is clicked', async () => {
        const onSelectCreateChannel = vi.fn()
        const u = userEvent.setup()

        render(
            <ChannelSidebar
                room={room} channels={[]} activeChannelId="" {...defaultProps}
                creatableChannelTypes={['text']} onSelectCreateChannel={onSelectCreateChannel}
            />
        )

        await u.click(screen.getByTitle('Add channel'))
        expect(onSelectCreateChannel).toHaveBeenCalled()
    })

    it('calls onSelectInvite when the invite button is clicked', async () => {
        const onSelectInvite = vi.fn()
        const u = userEvent.setup()

        render(
            <ChannelSidebar room={room} channels={[]} activeChannelId="" {...defaultProps} onSelectInvite={onSelectInvite} />
        )

        await u.click(screen.getByTitle('Invite people'))
        expect(onSelectInvite).toHaveBeenCalled()
    })

    it('shows the room settings button to every member and calls onSelectRoomSettings on click', async () => {
        const onSelectRoomSettings = vi.fn()
        const u = userEvent.setup()

        render(
            <ChannelSidebar room={room} channels={[]} activeChannelId="" {...defaultProps} onSelectRoomSettings={onSelectRoomSettings} />
        )

        await u.click(screen.getByTitle('Room settings'))
        expect(onSelectRoomSettings).toHaveBeenCalled()
    })

    it('marks the room settings button active only on the room-settings view', () => {
        const { rerender } = render(
            <ChannelSidebar room={room} channels={[]} activeChannelId="" {...defaultProps} />
        )
        expect(screen.getByTitle('Room settings')).not.toHaveClass('bg-sixth')

        rerender(
            <ChannelSidebar room={room} channels={[]} activeChannelId="" {...defaultProps} activeView={{ type: 'room-settings' }} />
        )
        expect(screen.getByTitle('Room settings')).toHaveClass('bg-sixth')
    })

    it('reflects a channel added to the shared store by another tab/user (e.g. via ChannelCreated)', () => {
        const channels: Channel[] = [channel({ id: 'c-text', name: 'general', type: 'text' })]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-text" {...defaultProps} />)

        act(() => {
            useChannels.getState().addChannel('room-1', channel({ id: 'c-new', name: 'new-room-channel', type: 'text' }))
        })

        expect(screen.getByText('new-room-channel')).toBeInTheDocument()
    })

    it('reflects a channel removed from the shared store by another tab/user (e.g. via ChannelDeleted)', () => {
        const channels: Channel[] = [channel({ id: 'c-text', name: 'general', type: 'text' })]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-text" {...defaultProps} />)

        act(() => {
            useChannels.getState().removeChannel('room-1', 'c-text')
        })

        expect(screen.queryByText('general')).not.toBeInTheDocument()
    })

    it('renders a channel type icon as an inline svg that inherits the surrounding text color', () => {
        const channels: Channel[] = [channel({ id: 'c-text', name: 'general', type: 'text' })]

        render(<ChannelSidebar room={room} channels={channels} activeChannelId="c-text" {...defaultProps} />)

        const icon = screen.getByText('general').closest('a')!.querySelector('svg')!

        expect(icon).toBeInTheDocument()
        expect(icon.getAttribute('stroke')).toBe('currentColor')
        expect(icon.getAttribute('fill')).toBe('none')
    })

    it('renders no per-channel row menu — rename/move/delete live in the channel settings panel', () => {
        const three: Channel[] = [
            channel({ id: 'c-a', name: 'alpha', position: 0 }),
            channel({ id: 'c-b', name: 'beta', position: 1 }),
        ]

        render(<ChannelSidebar room={room} channels={three} activeChannelId="c-a" {...defaultProps} />)

        expect(screen.queryByTitle('Channel actions')).not.toBeInTheDocument()
        expect(screen.queryByLabelText('Channel name')).not.toBeInTheDocument()
    })


    describe('unread badges', () => {
        const channels = (counts: Record<string, number | undefined>): Channel[] =>
            Object.entries(counts).map(([name, unread_count], position) =>
                channel({ id: `c-${name}`, name, position, unread_count }))

        it('shows a count badge and emphasizes the name of an unread channel', () => {
            render(<ChannelSidebar room={room} channels={channels({ general: 0, news: 3 })} activeChannelId="c-general" {...defaultProps} />)

            expect(screen.getByLabelText('3 unread')).toHaveTextContent('3')
            expect(screen.getByText('news').closest('a')?.parentElement).toHaveClass('font-semibold', '[&_a]:text-text-primary')
            expect(screen.getByText('general').closest('a')?.parentElement).not.toHaveClass('font-semibold')
        })

        it('caps the displayed count at 99+', () => {
            render(<ChannelSidebar room={room} channels={channels({ general: 0, busy: 100, almost: 99 })} activeChannelId="c-general" {...defaultProps} />)

            expect(screen.getByLabelText('100 unread')).toHaveTextContent('99+')
            expect(screen.getByLabelText('99 unread')).toHaveTextContent('99')
            expect(screen.getByLabelText('99 unread')).not.toHaveTextContent('99+')
        })

        it('shows no badge on a read channel or when the count is absent', () => {
            render(<ChannelSidebar room={room} channels={channels({ general: 0, news: undefined })} activeChannelId="c-other" {...defaultProps} />)

            expect(screen.queryByLabelText(/unread/)).not.toBeInTheDocument()
        })

        it('never shows a badge on the active channel', () => {
            render(<ChannelSidebar room={room} channels={channels({ general: 5 })} activeChannelId="c-general" {...defaultProps} />)

            expect(screen.queryByLabelText(/unread/)).not.toBeInTheDocument()
        })

        it('prefers a live useUnread count over the page prop once seeded/bumped', () => {
            useUnread.getState().seedChannels([{ id: 'c-general', unread_count: 7 }])

            render(<ChannelSidebar room={room} channels={channels({ general: 0 })} activeChannelId="c-other" {...defaultProps} />)

            expect(screen.getByLabelText('7 unread')).toHaveTextContent('7')
        })

        it('shows the badge on a voice channel row too, beside the row itself', () => {
            const list = [channel({ id: 'c-voice', name: 'Lounge', type: 'voice', unread_count: 2 })]

            render(<ChannelSidebar room={room} channels={list} activeChannelId="c-other" {...defaultProps} />)

            const badge = screen.getByLabelText('2 unread')
            const row = badge.parentElement as HTMLElement
            expect(row).toContainElement(screen.getByText('Lounge'))
            expect(badge).not.toContainElement(screen.getByText('Lounge'))
        })
    })
})
