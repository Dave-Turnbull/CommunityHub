import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { router } from '@inertiajs/react'
import { RoomSettingsPanel } from '@/components/layout/RoomSettingsPanel'
import * as api from '@/services/api'
import type { Room, RoomBan } from '@/types'

vi.mock('@inertiajs/react', () => ({
    router: { visit: vi.fn(), reload: vi.fn() },
}))

vi.mock('@/services/api', () => ({
    updateRoom: vi.fn(),
    deleteRoom: vi.fn(),
    leaveRoom: vi.fn(),
    reapplyRoomCeiling: vi.fn(),
    fetchRoomBans: vi.fn(),
    unbanRoomMember: vi.fn(),
    fetchRoomRoles: vi.fn(),
    createRole: vi.fn(),
    deleteRole: vi.fn(),
    reorderRoles: vi.fn(),
    fetchRoomNotificationDefaults: vi.fn(),
    updateRoomNotificationDefault: vi.fn(),
    createCustomEmoji: vi.fn(),
    deleteCustomEmoji: vi.fn(),
}))

const room: Room = {
    id: 'room-1',
    name: 'Cool Room',
    icon_url: 'https://example.com/old.png',
    owner_id: 'owner-1',
    invite_code: 'abc12345',
}

const member = {
    currentUserId: 'user-2', canManageRoom: false, canDeleteRoom: false, canManageRoles: false,
    canBanMembers: false, canManageNotificationDefaults: false, canReapplyCeiling: false, pushEnabled: true,
}
const owner = {
    currentUserId: 'owner-1', canManageRoom: true, canDeleteRoom: true, canManageRoles: false,
    canBanMembers: false, canManageNotificationDefaults: false, canReapplyCeiling: false, pushEnabled: true,
}

const axiosError = (status: number, data: object) =>
    Object.assign(new Error('request failed'), { isAxiosError: true, response: { status, data } })

describe('RoomSettingsPanel', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    describe('section visibility', () => {
        it('shows a plain member only the leave section', () => {
            render(<RoomSettingsPanel room={room} {...member} />)

            expect(screen.getByRole('button', { name: 'Leave room' })).toBeInTheDocument()
            expect(screen.queryByLabelText('Room name')).not.toBeInTheDocument()
            expect(screen.queryByLabelText('Type the room name to confirm')).not.toBeInTheDocument()
        })

        it('shows the edit form to a ManageRoom holder who cannot delete', () => {
            render(<RoomSettingsPanel room={room} {...member} canManageRoom />)

            expect(screen.getByLabelText('Room name')).toHaveValue('Cool Room')
            expect(screen.getByLabelText('Icon URL')).toHaveValue('https://example.com/old.png')
            expect(screen.getByRole('button', { name: 'Leave room' })).toBeInTheDocument()
            expect(screen.queryByLabelText('Type the room name to confirm')).not.toBeInTheDocument()
        })

        it('shows the owner the edit form and delete section, and explains why they cannot leave', () => {
            render(<RoomSettingsPanel room={room} {...owner} />)

            expect(screen.getByLabelText('Room name')).toBeInTheDocument()
            expect(screen.getByLabelText('Type the room name to confirm')).toBeInTheDocument()
            expect(screen.queryByRole('button', { name: 'Leave room' })).not.toBeInTheDocument()
            expect(screen.getByText(/can't leave it\. Delete the room instead/)).toBeInTheDocument()
        })
    })

    describe('editing', () => {
        it('saves the name and icon, then reloads the page props', async () => {
            const u = userEvent.setup()
            vi.mocked(api.updateRoom).mockResolvedValue({ ...room, name: 'New Name', icon_url: 'https://example.com/new.png' })
            render(<RoomSettingsPanel room={room} {...owner} />)

            await u.clear(screen.getByLabelText('Room name'))
            await u.type(screen.getByLabelText('Room name'), '  New Name ')
            await u.clear(screen.getByLabelText('Icon URL'))
            await u.type(screen.getByLabelText('Icon URL'), 'https://example.com/new.png')
            await u.click(screen.getByRole('button', { name: 'Save' }))

            await waitFor(() => expect(router.reload).toHaveBeenCalled())
            expect(api.updateRoom).toHaveBeenCalledWith('room-1', { name: 'New Name', icon_url: 'https://example.com/new.png' })
            expect(screen.getByText('Saved.')).toBeInTheDocument()
        })

        it('sends a null icon when the icon field is cleared', async () => {
            const u = userEvent.setup()
            vi.mocked(api.updateRoom).mockResolvedValue(room)
            render(<RoomSettingsPanel room={room} {...owner} />)

            await u.clear(screen.getByLabelText('Icon URL'))
            await u.click(screen.getByRole('button', { name: 'Save' }))

            await waitFor(() => expect(api.updateRoom).toHaveBeenCalledWith('room-1', { name: 'Cool Room', icon_url: null }))
        })

        it('disables Save while the name is blank', async () => {
            const u = userEvent.setup()
            render(<RoomSettingsPanel room={room} {...owner} />)

            await u.clear(screen.getByLabelText('Room name'))

            expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
        })

        it('shows the server validation message inline and does not reload', async () => {
            const u = userEvent.setup()
            vi.mocked(api.updateRoom).mockRejectedValue(
                axiosError(422, { message: 'The icon url field must be a valid URL.', errors: { icon_url: ['The icon url field must be a valid URL.'] } }),
            )
            render(<RoomSettingsPanel room={room} {...owner} />)

            await u.click(screen.getByRole('button', { name: 'Save' }))

            expect(await screen.findByText('The icon url field must be a valid URL.')).toBeInTheDocument()
            expect(router.reload).not.toHaveBeenCalled()
        })
    })

    describe('leaving', () => {
        it('asks for confirmation before leaving, then leaves and goes home', async () => {
            const u = userEvent.setup()
            vi.mocked(api.leaveRoom).mockResolvedValue()
            render(<RoomSettingsPanel room={room} {...member} />)

            await u.click(screen.getByRole('button', { name: 'Leave room' }))
            expect(api.leaveRoom).not.toHaveBeenCalled()
            expect(screen.getByText('Leave Cool Room?')).toBeInTheDocument()

            await u.click(screen.getByRole('button', { name: 'Yes, leave' }))

            await waitFor(() => expect(router.visit).toHaveBeenCalledWith('/'))
            expect(api.leaveRoom).toHaveBeenCalledWith('room-1')
        })

        it('cancelling the confirmation leaves nothing called', async () => {
            const u = userEvent.setup()
            render(<RoomSettingsPanel room={room} {...member} />)

            await u.click(screen.getByRole('button', { name: 'Leave room' }))
            await u.click(screen.getByRole('button', { name: 'Cancel' }))

            expect(screen.getByRole('button', { name: 'Leave room' })).toBeInTheDocument()
            expect(api.leaveRoom).not.toHaveBeenCalled()
        })

        it('shows the error inline and stays put when leaving fails', async () => {
            const u = userEvent.setup()
            vi.mocked(api.leaveRoom).mockRejectedValue(axiosError(422, { message: 'Transfer ownership or delete the room first.' }))
            render(<RoomSettingsPanel room={room} {...member} />)

            await u.click(screen.getByRole('button', { name: 'Leave room' }))
            await u.click(screen.getByRole('button', { name: 'Yes, leave' }))

            expect(await screen.findByText('Transfer ownership or delete the room first.')).toBeInTheDocument()
            expect(router.visit).not.toHaveBeenCalled()
        })
    })

    describe('deleting', () => {
        it('keeps the delete button disabled until the exact room name is typed', async () => {
            const u = userEvent.setup()
            render(<RoomSettingsPanel room={room} {...owner} />)
            const button = screen.getByRole('button', { name: 'Delete room' })
            const input = screen.getByLabelText('Type the room name to confirm')

            expect(button).toBeDisabled()

            await u.type(input, 'cool room')
            expect(button).toBeDisabled()

            await u.clear(input)
            await u.type(input, 'Cool Room')
            expect(button).toBeEnabled()
        })

        it('deletes the room and goes home', async () => {
            const u = userEvent.setup()
            vi.mocked(api.deleteRoom).mockResolvedValue()
            render(<RoomSettingsPanel room={room} {...owner} />)

            await u.type(screen.getByLabelText('Type the room name to confirm'), 'Cool Room')
            await u.click(screen.getByRole('button', { name: 'Delete room' }))

            await waitFor(() => expect(router.visit).toHaveBeenCalledWith('/'))
            expect(api.deleteRoom).toHaveBeenCalledWith('room-1')
        })

        it('shows the error inline and stays put when deleting fails', async () => {
            const u = userEvent.setup()
            vi.mocked(api.deleteRoom).mockRejectedValue(axiosError(403, {}))
            render(<RoomSettingsPanel room={room} {...owner} />)

            await u.type(screen.getByLabelText('Type the room name to confirm'), 'Cool Room')
            await u.click(screen.getByRole('button', { name: 'Delete room' }))

            expect(await screen.findByText("You don't have permission to do that.")).toBeInTheDocument()
            expect(router.visit).not.toHaveBeenCalled()
        })
    })

    describe('reapplying the server ceiling', () => {
        it('is hidden without canReapplyCeiling', () => {
            render(<RoomSettingsPanel room={room} {...owner} />)

            expect(screen.queryByRole('button', { name: 'Reapply server ceiling' })).not.toBeInTheDocument()
        })

        it('asks for confirmation, then reapplies and reloads the page props', async () => {
            const u = userEvent.setup()
            vi.mocked(api.reapplyRoomCeiling).mockResolvedValue({
                permission_ceiling_unrestricted: true,
                permissions: [],
                channel_categories: [],
            })
            render(<RoomSettingsPanel room={room} {...owner} canReapplyCeiling />)

            await u.click(screen.getByRole('button', { name: 'Reapply server ceiling' }))
            expect(api.reapplyRoomCeiling).not.toHaveBeenCalled()
            expect(screen.getByText('Reapply the ceiling now?')).toBeInTheDocument()

            await u.click(screen.getByRole('button', { name: 'Yes, reapply' }))

            await waitFor(() => expect(router.reload).toHaveBeenCalled())
            expect(api.reapplyRoomCeiling).toHaveBeenCalledWith('room-1')
            expect(screen.getByText('Reapplied.')).toBeInTheDocument()
        })

        it('cancelling the confirmation calls nothing', async () => {
            const u = userEvent.setup()
            render(<RoomSettingsPanel room={room} {...owner} canReapplyCeiling />)

            await u.click(screen.getByRole('button', { name: 'Reapply server ceiling' }))
            await u.click(screen.getByRole('button', { name: 'Cancel' }))

            expect(screen.getByRole('button', { name: 'Reapply server ceiling' })).toBeInTheDocument()
            expect(api.reapplyRoomCeiling).not.toHaveBeenCalled()
        })

        it('shows the error inline and stays put when reapplying fails', async () => {
            const u = userEvent.setup()
            vi.mocked(api.reapplyRoomCeiling).mockRejectedValue(axiosError(403, {}))
            render(<RoomSettingsPanel room={room} {...owner} canReapplyCeiling />)

            await u.click(screen.getByRole('button', { name: 'Reapply server ceiling' }))
            await u.click(screen.getByRole('button', { name: 'Yes, reapply' }))

            expect(await screen.findByText("You don't have permission to do that.")).toBeInTheDocument()
            expect(router.reload).not.toHaveBeenCalled()
        })
    })

    describe('tabs', () => {
        const makeBan = (id: string, name: string): RoomBan => ({
            id: `ban-${id}`,
            user: { id, username: name.toLowerCase(), display_name: name, avatar_url: null },
            banned_by: null,
            banned_at: '2026-01-01T00:00:00.000Z',
        })

        it('opens on Overview and offers neither a Roles nor a Bans tab without the permissions', () => {
            render(<RoomSettingsPanel room={room} {...owner} />)

            expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('data-state', 'active')
            expect(screen.queryByRole('tab', { name: 'Roles' })).not.toBeInTheDocument()
            expect(screen.queryByRole('tab', { name: 'Bans' })).not.toBeInTheDocument()
            expect(api.fetchRoomBans).not.toHaveBeenCalled()
        })

        it('offers a Roles tab with canManageRoles, fetching roles only once it is opened', async () => {
            vi.mocked(api.fetchRoomRoles).mockResolvedValue({ roles: [], members: [] })
            render(<RoomSettingsPanel room={room} {...owner} canManageRoles />)

            expect(api.fetchRoomRoles).not.toHaveBeenCalled()

            await userEvent.click(screen.getByRole('tab', { name: 'Roles' }))

            expect(await screen.findByPlaceholderText('New role name')).toBeInTheDocument()
            expect(api.fetchRoomRoles).toHaveBeenCalledWith('room-1')
            expect(screen.queryByLabelText('Room name')).not.toBeInTheDocument()
        })

        it('offers a Bans tab with canBanMembers, fetching only once it is opened', async () => {
            vi.mocked(api.fetchRoomBans).mockResolvedValue([makeBan('u-2', 'Mallory'), makeBan('u-3', 'Trudy')])
            render(<RoomSettingsPanel room={room} {...owner} canBanMembers />)

            expect(api.fetchRoomBans).not.toHaveBeenCalled()

            await userEvent.click(screen.getByRole('tab', { name: 'Bans' }))

            expect(await screen.findByText('Mallory')).toBeInTheDocument()
            expect(screen.getByText('Trudy')).toBeInTheDocument()
            expect(screen.getByText(/Banned — 2/)).toBeInTheDocument()
            expect(api.fetchRoomBans).toHaveBeenCalledWith('room-1')
        })

        it('hides the Overview content while the Bans tab is open', async () => {
            vi.mocked(api.fetchRoomBans).mockResolvedValue([])
            render(<RoomSettingsPanel room={room} {...owner} canBanMembers />)

            await userEvent.click(screen.getByRole('tab', { name: 'Bans' }))

            expect(await screen.findByText('No one is banned.')).toBeInTheDocument()
            expect(screen.queryByLabelText('Room name')).not.toBeInTheDocument()
        })

        it('unbans through the API and drops the row', async () => {
            vi.mocked(api.fetchRoomBans).mockResolvedValue([makeBan('u-2', 'Mallory'), makeBan('u-3', 'Trudy')])
            vi.mocked(api.unbanRoomMember).mockResolvedValue(undefined)
            render(<RoomSettingsPanel room={room} {...owner} canBanMembers />)

            await userEvent.click(screen.getByRole('tab', { name: 'Bans' }))
            await screen.findByText('Mallory')
            await userEvent.click(screen.getAllByRole('button', { name: 'Unban' })[0])

            expect(api.unbanRoomMember).toHaveBeenCalledWith('room-1', 'u-2')
            await waitFor(() => expect(screen.queryByText('Mallory')).not.toBeInTheDocument())
            expect(screen.getByText('Trudy')).toBeInTheDocument()
        })

        it('keeps the row and shows an error when unbanning fails', async () => {
            vi.mocked(api.fetchRoomBans).mockResolvedValue([makeBan('u-2', 'Mallory')])
            vi.mocked(api.unbanRoomMember).mockRejectedValue(axiosError(403, {}))
            render(<RoomSettingsPanel room={room} {...owner} canBanMembers />)

            await userEvent.click(screen.getByRole('tab', { name: 'Bans' }))
            await screen.findByText('Mallory')
            await userEvent.click(screen.getByRole('button', { name: 'Unban' }))

            expect(await screen.findByText("You don't have permission to do that.")).toBeInTheDocument()
            expect(screen.getByText('Mallory')).toBeInTheDocument()
        })

        it('shows an inline error when the ban list cannot be loaded', async () => {
            vi.mocked(api.fetchRoomBans).mockRejectedValue(axiosError(403, {}))
            render(<RoomSettingsPanel room={room} {...owner} canBanMembers />)

            await userEvent.click(screen.getByRole('tab', { name: 'Bans' }))

            expect(await screen.findByText("You don't have permission to do that.")).toBeInTheDocument()
        })

        it('offers a Notifications tab with canManageNotificationDefaults, fetching only once it is opened', async () => {
            vi.mocked(api.fetchRoomNotificationDefaults).mockResolvedValue([
                { category: 'room_message', in_app: null, push: null },
                { category: 'mention', in_app: null, push: null },
            ])
            render(<RoomSettingsPanel room={room} {...owner} canManageNotificationDefaults />)

            expect(api.fetchRoomNotificationDefaults).not.toHaveBeenCalled()

            await userEvent.click(screen.getByRole('tab', { name: 'Notifications' }))

            expect(await screen.findByText('Room Messages')).toBeInTheDocument()
            expect(screen.getByText('Mentions')).toBeInTheDocument()
            expect(api.fetchRoomNotificationDefaults).toHaveBeenCalledWith('room-1')
        })

        it('saves a room default through the API', async () => {
            vi.mocked(api.fetchRoomNotificationDefaults).mockResolvedValue([
                { category: 'room_message', in_app: null, push: null },
                { category: 'mention', in_app: null, push: null },
            ])
            vi.mocked(api.updateRoomNotificationDefault).mockResolvedValue({ category: 'room_message', in_app: true, push: null })
            render(<RoomSettingsPanel room={room} {...owner} canManageNotificationDefaults />)

            await userEvent.click(screen.getByRole('tab', { name: 'Notifications' }))
            await screen.findByText('Room Messages')

            const group = screen.getByRole('radiogroup', { name: 'Room Messages — In-app default' })
            await userEvent.click(within(group).getByRole('radio', { name: 'On' }))

            await waitFor(() => expect(api.updateRoomNotificationDefault).toHaveBeenCalledWith('room-1', {
                category: 'room_message', in_app: true, push: null,
            }))
        })

        it('saves a room push default through the API', async () => {
            vi.mocked(api.fetchRoomNotificationDefaults).mockResolvedValue([
                { category: 'room_message', in_app: null, push: null },
                { category: 'mention', in_app: null, push: null },
            ])
            vi.mocked(api.updateRoomNotificationDefault).mockResolvedValue({ category: 'room_message', in_app: null, push: true })
            render(<RoomSettingsPanel room={room} {...owner} canManageNotificationDefaults />)

            await userEvent.click(screen.getByRole('tab', { name: 'Notifications' }))
            await screen.findByText('Room Messages')

            const group = screen.getByRole('radiogroup', { name: 'Room Messages — Push default' })
            await userEvent.click(within(group).getByRole('radio', { name: 'On' }))

            await waitFor(() => expect(api.updateRoomNotificationDefault).toHaveBeenCalledWith('room-1', {
                category: 'room_message', in_app: null, push: true,
            }))
        })

        it('hides the Push column entirely when push is not configured server-side', async () => {
            vi.mocked(api.fetchRoomNotificationDefaults).mockResolvedValue([
                { category: 'room_message', in_app: null, push: null },
                { category: 'mention', in_app: null, push: null },
            ])
            render(<RoomSettingsPanel room={room} {...owner} canManageNotificationDefaults pushEnabled={false} />)

            await userEvent.click(screen.getByRole('tab', { name: 'Notifications' }))
            await screen.findByText('Room Messages')

            expect(screen.queryByText('Push')).not.toBeInTheDocument()
            expect(screen.queryByRole('radiogroup', { name: 'Room Messages — Push default' })).not.toBeInTheDocument()
            expect(screen.getByRole('radiogroup', { name: 'Room Messages — In-app default' })).toBeInTheDocument()
            expect(screen.queryByText(/every device where you've enabled push/)).not.toBeInTheDocument()
        })

        it('shows the Push column when push is configured server-side', async () => {
            vi.mocked(api.fetchRoomNotificationDefaults).mockResolvedValue([
                { category: 'room_message', in_app: null, push: null },
                { category: 'mention', in_app: null, push: null },
            ])
            render(<RoomSettingsPanel room={room} {...owner} canManageNotificationDefaults pushEnabled />)

            await userEvent.click(screen.getByRole('tab', { name: 'Notifications' }))
            await screen.findByText('Room Messages')

            expect(screen.getByText('Push')).toBeInTheDocument()
            expect(screen.getByRole('radiogroup', { name: 'Room Messages — Push default' })).toBeInTheDocument()
            expect(screen.getByText(/every device where you've enabled push/)).toBeInTheDocument()
        })
    })

    describe('Emojis tab', () => {
        const emoji = { id: 'emoji-1', room_id: 'room-1', name: 'party_parrot', image_url: 'https://example.com/parrot.gif' }

        it('does not offer an Emojis tab without canManageEmojis', () => {
            render(<RoomSettingsPanel room={room} {...owner} customEmojis={[emoji]} />)

            expect(screen.queryByRole('tab', { name: 'Emojis' })).not.toBeInTheDocument()
        })

        it('lists the room\'s custom emojis from the initial prop, with no fetch', async () => {
            render(<RoomSettingsPanel room={room} {...owner} canManageEmojis customEmojis={[emoji]} />)

            await userEvent.click(screen.getByRole('tab', { name: 'Emojis' }))

            expect(await screen.findByText(':party_parrot:')).toBeInTheDocument()
            expect(screen.getByAltText('party_parrot')).toHaveAttribute('src', 'https://example.com/parrot.gif')
        })

        it('adds an emoji through the API and shows it in the list', async () => {
            vi.mocked(api.createCustomEmoji).mockResolvedValue({ id: 'emoji-2', room_id: 'room-1', name: 'wave', image_url: 'https://example.com/wave.gif' })
            render(<RoomSettingsPanel room={room} {...owner} canManageEmojis customEmojis={[]} />)

            await userEvent.click(screen.getByRole('tab', { name: 'Emojis' }))
            await userEvent.type(screen.getByLabelText('Emoji name'), 'wave')
            await userEvent.type(screen.getByLabelText('Emoji image URL'), 'https://example.com/wave.gif')
            await userEvent.click(screen.getByRole('button', { name: 'Add' }))

            expect(api.createCustomEmoji).toHaveBeenCalledWith('room-1', 'wave', 'https://example.com/wave.gif')
            expect(await screen.findByText(':wave:')).toBeInTheDocument()
        })

        it('shows an inline error when adding an emoji fails', async () => {
            vi.mocked(api.createCustomEmoji).mockRejectedValue(axiosError(422, { message: 'That name is already taken.' }))
            render(<RoomSettingsPanel room={room} {...owner} canManageEmojis customEmojis={[]} />)

            await userEvent.click(screen.getByRole('tab', { name: 'Emojis' }))
            await userEvent.type(screen.getByLabelText('Emoji name'), 'wave')
            await userEvent.type(screen.getByLabelText('Emoji image URL'), 'https://example.com/wave.gif')
            await userEvent.click(screen.getByRole('button', { name: 'Add' }))

            expect(await screen.findByText('That name is already taken.')).toBeInTheDocument()
        })

        it('deletes an emoji through the API and drops it from the list', async () => {
            vi.mocked(api.deleteCustomEmoji).mockResolvedValue(undefined)
            render(<RoomSettingsPanel room={room} {...owner} canManageEmojis customEmojis={[emoji]} />)

            await userEvent.click(screen.getByRole('tab', { name: 'Emojis' }))
            await screen.findByText(':party_parrot:')
            await userEvent.click(screen.getByLabelText('Delete :party_parrot:'))

            expect(api.deleteCustomEmoji).toHaveBeenCalledWith('room-1', 'emoji-1')
            await waitFor(() => expect(screen.queryByText(':party_parrot:')).not.toBeInTheDocument())
        })
    })
})
