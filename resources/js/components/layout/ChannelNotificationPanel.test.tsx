import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChannelNotificationPanel } from '@/components/layout/ChannelNotificationPanel'
import * as api from '@/services/api'
import type { ChannelNotificationSettings } from '@/types'

vi.mock('@/services/api', () => ({
    fetchChannelNotificationSettings: vi.fn(),
    updateChannelNotificationSettings: vi.fn(),
    resetChannelNotificationSettings: vi.fn(),
}))

const noOverrides: ChannelNotificationSettings = {
    overrides: { room_message: null, mention: null },
    effective: {
        room_message: { email: false, in_app: false },
        mention: { email: false, in_app: true },
    },
}

describe('ChannelNotificationPanel', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    it('renders effective values, disabled, when there is no override', async () => {
        vi.mocked(api.fetchChannelNotificationSettings).mockResolvedValue(noOverrides)
        render(<ChannelNotificationPanel channelId="chan-1" onClose={vi.fn()} />)

        expect(await screen.findByText('Messages')).toBeInTheDocument()
        expect(screen.getByLabelText('In-app notifications for Messages')).not.toBeChecked()
        expect(screen.getByLabelText('In-app notifications for Messages')).toBeDisabled()
        expect(screen.getByLabelText('In-app notifications for Mentions')).toBeChecked()
        expect(screen.getByLabelText('In-app notifications for Mentions')).toBeDisabled()
        expect(screen.getAllByText('Customize')).toHaveLength(2)
    })

    it('Customize turns a row live by PUTting the current effective values', async () => {
        const u = userEvent.setup()
        vi.mocked(api.fetchChannelNotificationSettings).mockResolvedValue(noOverrides)
        vi.mocked(api.updateChannelNotificationSettings).mockResolvedValue({
            overrides: { room_message: { email: false, in_app: false }, mention: null },
            effective: noOverrides.effective,
        })
        render(<ChannelNotificationPanel channelId="chan-1" onClose={vi.fn()} />)

        await screen.findByText('Messages')
        await u.click(screen.getAllByText('Customize')[0])

        await waitFor(() =>
            expect(api.updateChannelNotificationSettings).toHaveBeenCalledWith('chan-1', {
                category: 'room_message',
                email: false,
                in_app: false,
            })
        )
    })

    it('Reset clears the override via DELETE', async () => {
        const u = userEvent.setup()
        const withOverride: ChannelNotificationSettings = {
            overrides: { room_message: { email: true, in_app: true }, mention: null },
            effective: noOverrides.effective,
        }
        vi.mocked(api.fetchChannelNotificationSettings).mockResolvedValue(withOverride)
        vi.mocked(api.resetChannelNotificationSettings).mockResolvedValue(noOverrides)
        render(<ChannelNotificationPanel channelId="chan-1" onClose={vi.fn()} />)

        await screen.findByText('Reset to default')
        await u.click(screen.getByText('Reset to default'))

        await waitFor(() => expect(api.resetChannelNotificationSettings).toHaveBeenCalledWith('chan-1', 'room_message'))
    })
})
