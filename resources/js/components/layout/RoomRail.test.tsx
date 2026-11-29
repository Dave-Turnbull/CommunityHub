import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { forwardRef } from 'react'
import type { ReactNode } from 'react'
import { RoomRail } from '@/components/layout/RoomRail'
import * as api from '@/services/api'
import { useUnread } from '@/stores'
import type { Room } from '@/types'

vi.mock('@inertiajs/react', () => ({
    // Radix's Tooltip.Trigger asChild clones this and attaches a ref —
    // forwardRef avoids a "function components cannot be given refs" warning.
    Link: forwardRef<HTMLAnchorElement, { href: string; children: ReactNode }>(
        ({ href, children }, ref) => <a href={href} ref={ref}>{children}</a>
    ),
    usePage: () => ({ url: '/' }),
}))

vi.mock('@/services/echo', () => ({
    subscribeNotifications: vi.fn(() => vi.fn()),
}))

vi.mock('@/services/api', () => ({
    fetchNotifications: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
}))

const rooms: Room[] = [
    { id: 'room-1', name: 'Cool Room', icon_url: null, owner_id: 'user-1', invite_code: 'abc123' },
]

describe('RoomRail', () => {
    afterEach(() => {
        vi.clearAllMocks()
        useUnread.setState({
            channelUnread: {},
            conversationUnread: {},
            channelRoom: {},
            roomHasUnread: {},
            seededRoomId: null,
        })
    })

    it('renders no unread badge when there are no unread notifications', async () => {
        vi.mocked(api.fetchNotifications).mockResolvedValue([])

        render(<RoomRail rooms={rooms} currentUserId="user-1" />)

        await screen.findByText('C')
        expect(screen.queryByText('1')).not.toBeInTheDocument()
    })

    it('shows an unread count badge on the Messages icon', async () => {
        vi.mocked(api.fetchNotifications).mockResolvedValue([
            {
                id: 'notif-1', user_id: 'user-1', type: 'direct_message',
                data: {
                    conversation_id: 'conv-1', message_id: 'msg-1', sender_id: 'user-2',
                    sender_name: 'Bob', preview: 'hey',
                },
                read_at: null, created_at: '2026-01-01T00:00:00Z',
            },
        ])

        render(<RoomRail rooms={rooms} currentUserId="user-1" />)

        expect(await screen.findByText('1')).toBeInTheDocument()
    })
    it('shows an unread dot on a room with unread messages and not on others', async () => {
        vi.mocked(api.fetchNotifications).mockResolvedValue([])
        const withUnread: Room[] = [
            { ...rooms[0], has_unread: true },
            { id: 'room-2', name: 'Quiet', icon_url: null, owner_id: 'user-1', invite_code: 'def456', has_unread: false },
        ]

        render(<RoomRail rooms={withUnread} currentUserId="user-1" />)

        await screen.findByText('C')
        const dots = screen.getAllByLabelText('Unread messages')
        expect(dots).toHaveLength(1)
        expect(screen.getByText('C').closest('a')).toContainElement(dots[0])
        expect(screen.getByText('Q').closest('a')).not.toContainElement(dots[0])
    })

    it('shows no unread dot when has_unread is absent', async () => {
        vi.mocked(api.fetchNotifications).mockResolvedValue([])

        render(<RoomRail rooms={rooms} currentUserId="user-1" />)

        await screen.findByText('C')
        expect(screen.queryByLabelText('Unread messages')).not.toBeInTheDocument()
    })

    it('reflects a live roomHasUnread store entry for a room other than the open one', async () => {
        vi.mocked(api.fetchNotifications).mockResolvedValue([])
        const withQuiet: Room[] = [
            { ...rooms[0], has_unread: false },
            { id: 'room-2', name: 'Quiet', icon_url: null, owner_id: 'user-1', invite_code: 'def456', has_unread: false },
        ]
        useUnread.getState().seedRoomHasUnread([{ id: 'room-2', has_unread: true }])

        render(<RoomRail rooms={withQuiet} currentUserId="user-1" />)

        await screen.findByText('C')
        const dots = screen.getAllByLabelText('Unread messages')
        expect(dots).toHaveLength(1)
        expect(screen.getByText('Q').closest('a')).toContainElement(dots[0])
        expect(screen.getByText('C').closest('a')).not.toContainElement(dots[0])
    })

    it('a live roomHasUnread:false entry overrides a stale has_unread:true prop', async () => {
        vi.mocked(api.fetchNotifications).mockResolvedValue([])
        const stale: Room[] = [{ ...rooms[0], has_unread: true }]
        useUnread.getState().seedRoomHasUnread([{ id: 'room-1', has_unread: false }])

        render(<RoomRail rooms={stale} currentUserId="user-1" />)

        await screen.findByText('C')
        expect(screen.queryByLabelText('Unread messages')).not.toBeInTheDocument()
    })
})
