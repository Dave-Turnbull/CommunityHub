import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NotificationPreferences } from '@/components/settings/NotificationPreferences'
import * as api from '@/services/api'
import * as push from '@/services/push'
import type { NotificationPreference } from '@/types'

let pageProps: { pushEnabled: boolean; vapidPublicKey: string | null } = {
    pushEnabled: false,
    vapidPublicKey: null,
}

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ props: pageProps }),
}))

vi.mock('@/services/api', () => ({
    fetchNotificationPreferences: vi.fn(),
    updateNotificationPreference: vi.fn(),
}))

vi.mock('@/services/push', () => ({
    isPushSupported: vi.fn(),
    isPushEnabledOnThisDevice: vi.fn(),
    enablePushOnThisDevice: vi.fn(),
    disablePushOnThisDevice: vi.fn(),
}))

const defaults: NotificationPreference[] = [
    { category: 'room_invite', email: true, in_app: true, push: false },
    { category: 'room_message', email: false, in_app: false, push: false },
    { category: 'direct_message', email: false, in_app: true, push: false },
]

describe('NotificationPreferences', () => {
    afterEach(() => {
        vi.clearAllMocks()
        pageProps = { pushEnabled: false, vapidPublicKey: null }
    })

    it('renders every category with its effective toggle state', async () => {
        pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

        render(<NotificationPreferences />)

        expect(await screen.findByText('Room Invites')).toBeInTheDocument()
        expect(screen.getByText('Room Messages')).toBeInTheDocument()
        expect(screen.getByText('Messages')).toBeInTheDocument()

        expect(screen.getByRole('switch', { name: 'Email notifications for Room Invites' }))
            .toHaveAttribute('aria-checked', 'true')
        expect(screen.getByRole('switch', { name: 'In-app notifications for Room Messages' }))
            .toHaveAttribute('aria-checked', 'false')
        expect(screen.getByRole('switch', { name: 'In-app notifications for Messages' }))
            .toHaveAttribute('aria-checked', 'true')
        expect(screen.getByRole('switch', { name: 'Push notifications for Room Invites' }))
            .toHaveAttribute('aria-checked', 'false')
    })

    it('flips a toggle and persists it via the API', async () => {
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
        vi.mocked(api.updateNotificationPreference).mockResolvedValue({
            category: 'room_invite', email: false, in_app: true, push: false,
        })
        const user = userEvent.setup()

        render(<NotificationPreferences />)
        await screen.findByText('Room Invites')

        await user.click(screen.getByRole('switch', { name: 'Email notifications for Room Invites' }))

        expect(api.updateNotificationPreference).toHaveBeenCalledWith({
            category: 'room_invite', email: false, in_app: true, push: false,
        })
        expect(screen.getByRole('switch', { name: 'Email notifications for Room Invites' }))
            .toHaveAttribute('aria-checked', 'false')
    })

    it('does not render an Email toggle for a category email is not supported for', async () => {
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

        render(<NotificationPreferences />)
        await screen.findByText('Messages')

        expect(screen.queryByRole('switch', { name: 'Email notifications for Messages' })).not.toBeInTheDocument()
        expect(screen.queryByRole('switch', { name: 'Email notifications for Room Messages' })).not.toBeInTheDocument()
        expect(screen.getByRole('switch', { name: 'Email notifications for Room Invites' })).toBeInTheDocument()
    })

    it('flips the push toggle for a category', async () => {
        pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
        vi.mocked(api.updateNotificationPreference).mockResolvedValue({
            category: 'room_invite', email: true, in_app: true, push: true,
        })
        const user = userEvent.setup()

        render(<NotificationPreferences />)
        await screen.findByText('Room Invites')

        await user.click(screen.getByRole('switch', { name: 'Push notifications for Room Invites' }))

        expect(api.updateNotificationPreference).toHaveBeenCalledWith({
            category: 'room_invite', email: true, in_app: true, push: true,
        })
    })

    it('push is freely toggleable for direct_message, unlike in_app', async () => {
        pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
        vi.mocked(api.updateNotificationPreference).mockResolvedValue({
            category: 'direct_message', email: false, in_app: true, push: true,
        })
        const user = userEvent.setup()

        render(<NotificationPreferences />)
        await screen.findByText('Messages')

        const pushToggle = screen.getByRole('switch', { name: 'Push notifications for Messages' })
        expect(pushToggle).not.toBeDisabled()

        await user.click(pushToggle)
        expect(api.updateNotificationPreference).toHaveBeenCalledWith({
            category: 'direct_message', email: false, in_app: true, push: true,
        })
    })

    it('disables the Messages in-app toggle so it cannot be turned off', async () => {
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

        render(<NotificationPreferences />)

        expect(await screen.findByRole('switch', { name: 'In-app notifications for Messages' }))
            .toBeDisabled()
    })

    it('does not call the API when clicking the locked Messages in-app toggle', async () => {
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
        const user = userEvent.setup()

        render(<NotificationPreferences />)
        const toggle = await screen.findByRole('switch', { name: 'In-app notifications for Messages' })
        await user.click(toggle)

        expect(api.updateNotificationPreference).not.toHaveBeenCalled()
    })

    it('leaves the other categories in-app toggles enabled', async () => {
        vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

        render(<NotificationPreferences />)

        expect(await screen.findByRole('switch', { name: 'In-app notifications for Room Invites' }))
            .not.toBeDisabled()
        expect(screen.getByRole('switch', { name: 'In-app notifications for Room Messages' }))
            .not.toBeDisabled()
    })

    describe('Push column', () => {
        it('is hidden entirely when push is not configured server-side', async () => {
            pageProps = { pushEnabled: false, vapidPublicKey: null }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

            render(<NotificationPreferences />)
            await screen.findByText('Room Invites')

            expect(screen.queryByText('Push')).not.toBeInTheDocument()
            expect(screen.queryByRole('switch', { name: 'Push notifications for Room Invites' })).not.toBeInTheDocument()
            expect(screen.getByRole('switch', { name: 'Email notifications for Room Invites' })).toBeInTheDocument()
            expect(screen.queryByText(/apply to all of your devices/)).not.toBeInTheDocument()
        })

        it('is shown when push is configured server-side', async () => {
            pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

            render(<NotificationPreferences />)
            await screen.findByText('Room Invites')

            expect(screen.getByText('Push')).toBeInTheDocument()
            expect(screen.getByRole('switch', { name: 'Push notifications for Room Invites' })).toBeInTheDocument()
            expect(screen.getByText(/apply to all of your devices/)).toBeInTheDocument()
        })
    })

    describe('device section', () => {
        it('is hidden when push is not configured server-side', async () => {
            pageProps = { pushEnabled: false, vapidPublicKey: null }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)

            render(<NotificationPreferences />)
            await screen.findByText('Room Invites')

            expect(screen.queryByText('This device')).not.toBeInTheDocument()
        })

        it('is shown when push is configured, with an enable button when not yet enabled on this device', async () => {
            pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
            vi.mocked(push.isPushSupported).mockReturnValue(true)
            vi.mocked(push.isPushEnabledOnThisDevice).mockResolvedValue(false)

            render(<NotificationPreferences />)

            expect(await screen.findByText('This device')).toBeInTheDocument()
            expect(await screen.findByRole('button', { name: 'Enable on this device' })).toBeInTheDocument()
        })

        it('shows a disable button when already enabled on this device', async () => {
            pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
            vi.mocked(push.isPushSupported).mockReturnValue(true)
            vi.mocked(push.isPushEnabledOnThisDevice).mockResolvedValue(true)

            render(<NotificationPreferences />)

            expect(await screen.findByRole('button', { name: 'Disable on this device' })).toBeInTheDocument()
        })

        it('enabling calls enablePushOnThisDevice with the vapid key', async () => {
            pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
            vi.mocked(push.isPushSupported).mockReturnValue(true)
            vi.mocked(push.isPushEnabledOnThisDevice).mockResolvedValue(false)
            vi.mocked(push.enablePushOnThisDevice).mockResolvedValue({} as PushSubscription)
            const user = userEvent.setup()

            render(<NotificationPreferences />)
            const button = await screen.findByRole('button', { name: 'Enable on this device' })
            await user.click(button)

            expect(push.enablePushOnThisDevice).toHaveBeenCalledWith('fake-vapid-key')
            expect(await screen.findByRole('button', { name: 'Disable on this device' })).toBeInTheDocument()
        })

        it('disabling calls disablePushOnThisDevice', async () => {
            pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
            vi.mocked(push.isPushSupported).mockReturnValue(true)
            vi.mocked(push.isPushEnabledOnThisDevice).mockResolvedValue(true)
            vi.mocked(push.disablePushOnThisDevice).mockResolvedValue(undefined)
            const user = userEvent.setup()

            render(<NotificationPreferences />)
            const button = await screen.findByRole('button', { name: 'Disable on this device' })
            await user.click(button)

            expect(push.disablePushOnThisDevice).toHaveBeenCalled()
            expect(await screen.findByRole('button', { name: 'Enable on this device' })).toBeInTheDocument()
        })

        it('shows an unsupported message when the browser lacks push support', async () => {
            pageProps = { pushEnabled: true, vapidPublicKey: 'fake-vapid-key' }
            vi.mocked(api.fetchNotificationPreferences).mockResolvedValue(defaults)
            vi.mocked(push.isPushSupported).mockReturnValue(false)

            render(<NotificationPreferences />)

            expect(await screen.findByText(/supported in this browser/)).toBeInTheDocument()
        })
    })
})
