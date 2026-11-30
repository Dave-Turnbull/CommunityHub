import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChannelNotificationPreferencesPanel } from '@/components/layout/ChannelNotificationPreferencesPanel'
import * as api from '@/services/api'

vi.mock('@/services/api', () => ({
    fetchChannelNotificationPreferences: vi.fn(),
    updateChannelNotificationPreference: vi.fn(),
}))

const axiosError = (status: number, data: object) =>
    Object.assign(new Error('request failed'), { isAxiosError: true, response: { status, data } })

describe('ChannelNotificationPreferencesPanel', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    it('self-fetches on mount and renders both categories', async () => {
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: false, push: null },
            { category: 'mention', in_app: null, push: null },
        ])

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={vi.fn()} />)

        expect(await screen.findByText('Room Messages')).toBeInTheDocument()
        expect(screen.getByText('Mentions')).toBeInTheDocument()
        expect(api.fetchChannelNotificationPreferences).toHaveBeenCalledWith('chan-1')
    })

    it('reflects a stored tri-state value and defaults the rest', async () => {
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: false, push: null },
            { category: 'mention', in_app: null, push: null },
        ])

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={vi.fn()} />)
        await screen.findByText('Room Messages')

        const roomMessageInApp = screen.getByRole('radiogroup', { name: 'Room Messages — In-app' })
        expect(within(roomMessageInApp).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true')

        const mentionInApp = screen.getByRole('radiogroup', { name: 'Mentions — In-app' })
        expect(within(mentionInApp).getByRole('radio', { name: 'Default' })).toHaveAttribute('aria-checked', 'true')
    })

    it('saves a delivery override through the API, carrying the other delivery along unchanged', async () => {
        const user = userEvent.setup()
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: null, push: null },
            { category: 'mention', in_app: null, push: null },
        ])
        vi.mocked(api.updateChannelNotificationPreference).mockResolvedValue({
            category: 'room_message', in_app: true, push: null,
        })

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={vi.fn()} />)
        await screen.findByText('Room Messages')

        const group = screen.getByRole('radiogroup', { name: 'Room Messages — In-app' })
        await user.click(within(group).getByRole('radio', { name: 'On' }))

        await waitFor(() => expect(api.updateChannelNotificationPreference).toHaveBeenCalledWith('chan-1', {
            category: 'room_message', in_app: true, push: null,
        }))
    })

    it('saves a push override through the API', async () => {
        const user = userEvent.setup()
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: null, push: null },
            { category: 'mention', in_app: null, push: null },
        ])
        vi.mocked(api.updateChannelNotificationPreference).mockResolvedValue({
            category: 'room_message', in_app: null, push: true,
        })

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={vi.fn()} />)
        await screen.findByText('Room Messages')

        const group = screen.getByRole('radiogroup', { name: 'Room Messages — Push' })
        await user.click(within(group).getByRole('radio', { name: 'On' }))

        await waitFor(() => expect(api.updateChannelNotificationPreference).toHaveBeenCalledWith('chan-1', {
            category: 'room_message', in_app: null, push: true,
        }))
    })

    it('hides the Push column entirely when push is not configured server-side', async () => {
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: null, push: null },
            { category: 'mention', in_app: null, push: null },
        ])

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled={false} onClose={vi.fn()} />)
        await screen.findByText('Room Messages')

        expect(screen.queryByText('Push')).not.toBeInTheDocument()
        expect(screen.queryByRole('radiogroup', { name: 'Room Messages — Push' })).not.toBeInTheDocument()
        expect(screen.getByRole('radiogroup', { name: 'Room Messages — In-app' })).toBeInTheDocument()
        expect(screen.queryByText(/every device where you've enabled push/)).not.toBeInTheDocument()
    })

    it('shows the push device hint when push is configured server-side', async () => {
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: null, push: null },
            { category: 'mention', in_app: null, push: null },
        ])

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={vi.fn()} />)
        await screen.findByText('Room Messages')

        expect(screen.getByText(/every device where you've enabled push/)).toBeInTheDocument()
    })

    it('shows an inline error when the preferences cannot be loaded', async () => {
        vi.mocked(api.fetchChannelNotificationPreferences).mockRejectedValue(axiosError(403, {}))

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={vi.fn()} />)

        expect(await screen.findByText("You don't have permission to do that.")).toBeInTheDocument()
    })

    it('calls onClose when the Close button is clicked', async () => {
        const user = userEvent.setup()
        const onClose = vi.fn()
        vi.mocked(api.fetchChannelNotificationPreferences).mockResolvedValue([
            { category: 'room_message', in_app: null, push: null },
            { category: 'mention', in_app: null, push: null },
        ])

        render(<ChannelNotificationPreferencesPanel channelId="chan-1" pushEnabled onClose={onClose} />)
        await screen.findByText('Room Messages')

        await user.click(screen.getByRole('button', { name: 'Close' }))
        expect(onClose).toHaveBeenCalled()
    })
})
