import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { router } from '@inertiajs/react'
import { ChannelPermissionsPanel } from '@/components/layout/ChannelPermissionsPanel'
import { useChannels } from '@/stores'
import * as api from '@/services/api'
import type { Channel, Role } from '@/types'

vi.mock('@inertiajs/react', () => ({
    router: { visit: vi.fn() },
}))

vi.mock('@/services/api', () => ({
    updateChannelPermissions: vi.fn(),
    updateChannel: vi.fn(),
    deleteChannel: vi.fn(),
    reorderChannels: vi.fn(),
}))

const roles: Role[] = [
    { id: 'role-owner', room_id: 'room-1', name: 'Owner', position: 100, is_default: false, is_system: true },
    { id: 'role-member', room_id: 'room-1', name: 'Member', position: 0, is_default: true, is_system: true },
]

function channel(overrides: Partial<Channel>): Channel {
    return {
        id: 'chan-1', room_id: 'room-1', name: 'general', type: 'text', topic: null,
        position: 0, voice_mode: 'auto', settings: null, visibility_roles: [], permission_overrides: [],
        ...overrides,
    }
}

describe('ChannelPermissionsPanel visibility', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    it('renders a toggle per room role', () => {
        render(<ChannelPermissionsPanel channel={channel({})} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={vi.fn()} onClose={vi.fn()} />)

        expect(screen.getByLabelText('Owner')).toBeInTheDocument()
        expect(screen.getByLabelText('Member')).toBeInTheDocument()
    })

    it('reflects previously restricted roles as checked', () => {
        render(
            <ChannelPermissionsPanel
                channel={channel({ visibility_roles: [roles[0]] })}
                roomRoles={roles}
                canManageVisibility
                canManageChannel={false}
                onUpdated={vi.fn()}
                onClose={vi.fn()}
            />
        )

        expect(screen.getByLabelText('Owner').getAttribute('aria-checked')).toBe('true')
        expect(screen.getByLabelText('Member').getAttribute('aria-checked')).toBe('false')
    })

    it('saves the toggled visibility set alongside an empty override list', async () => {
        vi.mocked(api.updateChannelPermissions).mockResolvedValue(channel({}))
        const onUpdated = vi.fn()
        const u = userEvent.setup()

        render(<ChannelPermissionsPanel channel={channel({})} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={onUpdated} onClose={vi.fn()} />)

        await u.click(screen.getByLabelText('Owner'))
        await u.click(screen.getByRole('button', { name: 'Save' }))

        expect(api.updateChannelPermissions).toHaveBeenCalledWith('chan-1', {
            visibility_role_ids: ['role-owner'],
            permission_overrides: [],
        })
        expect(onUpdated).toHaveBeenCalled()
    })
})

describe('ChannelPermissionsPanel permission overrides — capability-aware filtering', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    it('offers Send Messages but not Vote on a plain text channel', () => {
        render(<ChannelPermissionsPanel channel={channel({ type: 'text' })} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={vi.fn()} onClose={vi.fn()} />)

        // Once per room role.
        expect(screen.getAllByText('Send Messages')).toHaveLength(roles.length)
        expect(screen.queryByText('Vote')).not.toBeInTheDocument()
    })

    it('offers only Manage Channel Visibility (no content permissions) on a voice channel', () => {
        render(<ChannelPermissionsPanel channel={channel({ type: 'voice' })} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={vi.fn()} onClose={vi.fn()} />)

        // No messages exist in a voice channel, so none of the content
        // permissions show — but visibility management still meaningfully
        // applies to any channel, voice included.
        expect(screen.getAllByText('Manage Channel Visibility')).toHaveLength(roles.length)
        expect(screen.queryByText('Send Messages')).not.toBeInTheDocument()
        expect(screen.queryByText('React')).not.toBeInTheDocument()
        expect(screen.getByText('Visible to')).toBeInTheDocument()
    })

    it('offers Post Announcements but not Send Messages on an announcement channel', () => {
        render(<ChannelPermissionsPanel channel={channel({ type: 'announcement' })} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={vi.fn()} onClose={vi.fn()} />)

        expect(screen.getAllByText('Post Announcements')).toHaveLength(roles.length)
        expect(screen.queryByText('Send Messages')).not.toBeInTheDocument()
    })

    it('starts a role/permission cell at Inherit when no override row exists', () => {
        render(<ChannelPermissionsPanel channel={channel({ type: 'text' })} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={vi.fn()} onClose={vi.fn()} />)

        const group = screen.getByRole('radiogroup', { name: 'Owner — Send Messages' })
        expect(group.querySelector('[aria-checked="true"]')?.textContent).toBe('Inherit')
    })

    it('reflects an existing allow override', () => {
        render(
            <ChannelPermissionsPanel
                channel={channel({
                    type: 'text',
                    permission_overrides: [{ id: 'o1', role_id: 'role-owner', permission: 'send_messages', allowed: true }],
                })}
                roomRoles={roles}
                canManageVisibility
                canManageChannel={false}
                onUpdated={vi.fn()}
                onClose={vi.fn()}
            />
        )

        const group = screen.getByRole('radiogroup', { name: 'Owner — Send Messages' })
        expect(group.querySelector('[aria-checked="true"]')?.textContent).toBe('Allow')
    })

    it('clicking Deny then saving includes an allowed: false row for that role/permission', async () => {
        vi.mocked(api.updateChannelPermissions).mockResolvedValue(channel({}))
        const u = userEvent.setup()

        render(<ChannelPermissionsPanel channel={channel({ type: 'text' })} roomRoles={roles} canManageVisibility canManageChannel={false} onUpdated={vi.fn()} onClose={vi.fn()} />)

        const group = screen.getByRole('radiogroup', { name: 'Member — Send Messages' })
        await u.click(within(group).getByRole('radio', { name: 'Deny' }))
        await u.click(screen.getByRole('button', { name: 'Save' }))

        expect(api.updateChannelPermissions).toHaveBeenCalledWith('chan-1', {
            visibility_role_ids: [],
            permission_overrides: [{ role_id: 'role-member', permission: 'send_messages', allowed: false }],
        })
    })
})

describe('ChannelPermissionsPanel channel management', () => {
    const three: Channel[] = [
        channel({ id: 'chan-1', name: 'alpha', position: 0 }),
        channel({ id: 'chan-2', name: 'beta', position: 1 }),
        channel({ id: 'chan-3', name: 'gamma', position: 2 }),
    ]

    beforeEach(() => {
        useChannels.setState({ channels: { 'room-1': three } })
    })

    afterEach(() => {
        vi.clearAllMocks()
    })

    const renderPanel = (props: Partial<{ canManageVisibility: boolean; canManageChannel: boolean; channel: Channel }> = {}) =>
        render(
            <ChannelPermissionsPanel
                channel={props.channel ?? three[1]}
                roomRoles={roles}
                canManageVisibility={props.canManageVisibility ?? false}
                canManageChannel={props.canManageChannel ?? true}
                onUpdated={vi.fn()}
                onClose={vi.fn()}
            />
        )

    it('is hidden without the channel-management permission', () => {
        renderPanel({ canManageChannel: false, canManageVisibility: true })

        expect(screen.queryByLabelText('Channel name')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Move up' })).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Delete channel' })).not.toBeInTheDocument()
    })

    it('renders on its own, with no visibility grid, when only channel management is held', () => {
        renderPanel()

        expect(screen.getByLabelText('Channel name')).toHaveValue('beta')
        expect(screen.queryByText('Visible to')).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
    })

    it('renders both sections when both permissions are held', () => {
        renderPanel({ canManageVisibility: true })

        expect(screen.getByLabelText('Channel name')).toBeInTheDocument()
        expect(screen.getByText('Visible to')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    })

    it('renames through updateChannel and updates the shared channel store', async () => {
        vi.mocked(api.updateChannel).mockResolvedValue(channel({ id: 'chan-2', name: 'renamed' }))
        const u = userEvent.setup()
        renderPanel()

        await u.clear(screen.getByLabelText('Channel name'))
        await u.type(screen.getByLabelText('Channel name'), 'renamed')
        await u.click(screen.getByRole('button', { name: 'Rename' }))

        expect(api.updateChannel).toHaveBeenCalledWith('chan-2', { name: 'renamed' })
        await waitFor(() =>
            expect(useChannels.getState().channels['room-1'].find((c) => c.id === 'chan-2')?.name).toBe('renamed')
        )
    })

    it('leaves Rename disabled while the name is unchanged or blank', async () => {
        const u = userEvent.setup()
        renderPanel()

        expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled()

        await u.clear(screen.getByLabelText('Channel name'))
        expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled()
    })

    it('shows an inline error when a rename fails', async () => {
        vi.mocked(api.updateChannel).mockRejectedValue(new Error('boom'))
        const u = userEvent.setup()
        renderPanel()

        await u.type(screen.getByLabelText('Channel name'), '-x')
        await u.click(screen.getByRole('button', { name: 'Rename' }))

        expect(await screen.findByText(/Renaming the channel failed/)).toBeInTheDocument()
    })

    it('moves the channel down by sending the full reordered id list', async () => {
        vi.mocked(api.reorderChannels).mockResolvedValue(undefined)
        const u = userEvent.setup()
        renderPanel()

        await u.click(screen.getByRole('button', { name: 'Move down' }))

        expect(api.reorderChannels).toHaveBeenCalledWith('room-1', ['chan-1', 'chan-3', 'chan-2'])
        await waitFor(() =>
            expect(useChannels.getState().channels['room-1'].map((c) => c.id)).toEqual(['chan-1', 'chan-3', 'chan-2'])
        )
    })

    it('moves the channel up by sending the full reordered id list', async () => {
        vi.mocked(api.reorderChannels).mockResolvedValue(undefined)
        const u = userEvent.setup()
        renderPanel()

        await u.click(screen.getByRole('button', { name: 'Move up' }))

        expect(api.reorderChannels).toHaveBeenCalledWith('room-1', ['chan-2', 'chan-1', 'chan-3'])
    })

    it('disables Move up on the first channel of its type and Move down on the last', () => {
        const { unmount } = renderPanel({ channel: three[0] })
        expect(screen.getByRole('button', { name: 'Move up' })).toBeDisabled()
        expect(screen.getByRole('button', { name: 'Move down' })).toBeEnabled()
        unmount()

        renderPanel({ channel: three[2] })
        expect(screen.getByRole('button', { name: 'Move up' })).toBeEnabled()
        expect(screen.getByRole('button', { name: 'Move down' })).toBeDisabled()
    })

    it('reorders only within the channel type group', async () => {
        useChannels.setState({
            channels: {
                'room-1': [
                    channel({ id: 'chan-1', name: 'alpha', type: 'text', position: 0 }),
                    channel({ id: 'chan-v', name: 'Lounge', type: 'voice', position: 1 }),
                    channel({ id: 'chan-2', name: 'beta', type: 'text', position: 2 }),
                ],
            },
        })
        vi.mocked(api.reorderChannels).mockResolvedValue(undefined)
        const u = userEvent.setup()
        renderPanel({ channel: channel({ id: 'chan-1', name: 'alpha', type: 'text', position: 0 }) })

        await u.click(screen.getByRole('button', { name: 'Move down' }))

        expect(api.reorderChannels).toHaveBeenCalledWith('room-1', ['chan-2', 'chan-v', 'chan-1'])
    })

    it('needs a confirmation step before deleting', async () => {
        const u = userEvent.setup()
        renderPanel()

        await u.click(screen.getByRole('button', { name: 'Delete channel' }))

        expect(api.deleteChannel).not.toHaveBeenCalled()
        expect(screen.getByText(/permanently removes the channel/)).toBeInTheDocument()

        await u.click(screen.getByRole('button', { name: 'Keep channel' }))

        expect(screen.queryByRole('button', { name: 'Yes, delete' })).not.toBeInTheDocument()
    })

    it('deletes after confirming, drops the channel from the store and navigates to the room', async () => {
        vi.mocked(api.deleteChannel).mockResolvedValue(undefined)
        const u = userEvent.setup()
        renderPanel()

        await u.click(screen.getByRole('button', { name: 'Delete channel' }))
        await u.click(screen.getByRole('button', { name: 'Yes, delete' }))

        expect(api.deleteChannel).toHaveBeenCalledWith('chan-2')
        await waitFor(() => expect(router.visit).toHaveBeenCalledWith('/rooms/room-1'))
        expect(useChannels.getState().channels['room-1'].map((c) => c.id)).toEqual(['chan-1', 'chan-3'])
    })

    it('keeps the channel and shows an error when deleting fails', async () => {
        vi.mocked(api.deleteChannel).mockRejectedValue(new Error('boom'))
        const u = userEvent.setup()
        renderPanel()

        await u.click(screen.getByRole('button', { name: 'Delete channel' }))
        await u.click(screen.getByRole('button', { name: 'Yes, delete' }))

        expect(await screen.findByText(/Deleting the channel failed/)).toBeInTheDocument()
        expect(router.visit).not.toHaveBeenCalled()
    })
})
