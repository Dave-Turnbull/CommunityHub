import { useEffect, useState } from 'react'
import { clsx } from 'clsx'
import { usePage } from '@inertiajs/react'
import { Toggle } from '@/components/ui/Toggle'
import { fetchNotificationPreferences, updateNotificationPreference } from '@/services/api'
import {
    disablePushOnThisDevice,
    enablePushOnThisDevice,
    isPushEnabledOnThisDevice,
    isPushSupported,
} from '@/services/push'
import { NOTIFICATION_CATEGORY_LABELS, NOTIFICATION_EMAIL_SUPPORTED, NOTIFICATION_IN_APP_LOCKED } from '@/types'
import type { NotificationCategory, NotificationPreference, SharedProps } from '@/types'

const DESCRIPTIONS: Record<NotificationCategory, string> = {
    room_invite: 'Someone invites you to a room.',
    room_message: 'A new message is posted in a room you belong to.',
    direct_message: 'Someone sends you a direct message. Always on — this is your inbox.',
    comment_reply: 'Someone replies to your message or comment.',
    mention: 'Someone @-mentions you in a channel message.',
}

const CATEGORY_ORDER: NotificationCategory[] = ['room_invite', 'room_message', 'direct_message', 'comment_reply', 'mention']

export function NotificationPreferences() {
    const { pushEnabled, vapidPublicKey } = usePage().props as unknown as SharedProps
    const [preferences, setPreferences] = useState<NotificationPreference[]>([])
    const [loaded, setLoaded] = useState(false)

    useEffect(() => {
        fetchNotificationPreferences().then((data) => {
            setPreferences(data)
            setLoaded(true)
        })
    }, [])

    const preferenceFor = (category: NotificationCategory): NotificationPreference =>
        preferences.find((p) => p.category === category) ?? { category, email: false, in_app: false, push: false }

    const toggle = (category: NotificationCategory, field: 'email' | 'in_app' | 'push', value: boolean) => {
        if (field === 'in_app' && !value && NOTIFICATION_IN_APP_LOCKED.includes(category)) return

        const next = { ...preferenceFor(category), [field]: value }

        setPreferences((prev) => {
            const others = prev.filter((p) => p.category !== category)
            return [...others, next]
        })
        updateNotificationPreference(next)
    }

    if (!loaded) {
        return <p className="text-sm text-text-muted">Loading…</p>
    }

    return (
        <div className="space-y-6">
            <div className="bg-second rounded-lg divide-y divide-fifth">
                <div className={clsx('grid gap-4 px-6 py-3 text-xxs font-semibold uppercase tracking-wide text-text-muted', pushEnabled ? 'grid-cols-[1fr,auto,auto,auto]' : 'grid-cols-[1fr,auto,auto]')}>
                    <span>Category</span>
                    <span className="w-12 text-center">Email</span>
                    <span className="w-12 text-center">In-app</span>
                    {pushEnabled && <span className="w-12 text-center">Push</span>}
                </div>

                {CATEGORY_ORDER.map((category) => {
                    const pref = preferenceFor(category)
                    const label = NOTIFICATION_CATEGORY_LABELS[category]
                    const inAppLocked = NOTIFICATION_IN_APP_LOCKED.includes(category)
                    const emailSupported = NOTIFICATION_EMAIL_SUPPORTED.includes(category)

                    return (
                        <div key={category} className={clsx('grid gap-4 items-center px-6 py-4', pushEnabled ? 'grid-cols-[1fr,auto,auto,auto]' : 'grid-cols-[1fr,auto,auto]')}>
                            <div>
                                <p className="text-sm font-medium text-text-primary">{label}</p>
                                <p className="text-xs text-text-muted mt-0.5">{DESCRIPTIONS[category]}</p>
                            </div>

                            <div className="w-12 flex justify-center">
                                {emailSupported ? (
                                    <Toggle
                                        checked={pref.email}
                                        onChange={(checked) => toggle(category, 'email', checked)}
                                        label={`Email notifications for ${label}`}
                                    />
                                ) : (
                                    <span className="text-text-muted" aria-hidden="true">—</span>
                                )}
                            </div>

                            <div className="w-12 flex justify-center">
                                <Toggle
                                    checked={pref.in_app}
                                    onChange={(checked) => toggle(category, 'in_app', checked)}
                                    label={`In-app notifications for ${label}`}
                                    disabled={inAppLocked}
                                />
                            </div>

                            {pushEnabled && (
                                <div className="w-12 flex justify-center">
                                    <Toggle
                                        checked={pref.push}
                                        onChange={(checked) => toggle(category, 'push', checked)}
                                        label={`Push notifications for ${label}`}
                                    />
                                </div>
                            )}
                        </div>
                    )
                })}
            </div>

            {pushEnabled && (
                <p className="text-xs text-text-muted">
                    Push preferences above apply to all of your devices; the setting below controls whether
                    this device receives them.
                </p>
            )}

            {pushEnabled && vapidPublicKey && <PushDeviceSection vapidPublicKey={vapidPublicKey} />}
        </div>
    )
}

function PushDeviceSection({ vapidPublicKey }: { vapidPublicKey: string }) {
    const [enabled, setEnabled] = useState(false)
    const [checked, setChecked] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const supported = isPushSupported()

    useEffect(() => {
        if (!supported) {
            setChecked(true)
            return
        }

        isPushEnabledOnThisDevice().then((value) => {
            setEnabled(value)
            setChecked(true)
        })
    }, [supported])

    const enable = async () => {
        setBusy(true)
        setError(null)

        try {
            await enablePushOnThisDevice(vapidPublicKey)
            setEnabled(true)
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not enable push notifications on this device.')
        } finally {
            setBusy(false)
        }
    }

    const disable = async () => {
        setBusy(true)
        setError(null)

        try {
            await disablePushOnThisDevice()
            setEnabled(false)
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not disable push notifications on this device.')
        } finally {
            setBusy(false)
        }
    }

    if (!checked) {
        return null
    }

    return (
        <div className="bg-second rounded-lg px-6 py-4 space-y-2">
            <p className="text-sm font-medium text-text-primary">This device</p>

            {!supported ? (
                <p className="text-xs text-text-muted">Push notifications aren't supported in this browser.</p>
            ) : (
                <>
                    <p className="text-xs text-text-muted">
                        {enabled
                            ? 'Push notifications are enabled on this device.'
                            : 'Enable push notifications to get the categories above delivered to this device, even when the app is closed.'}
                    </p>
                    {error && <p className="text-xs text-danger">{error}</p>}
                    <button
                        type="button"
                        onClick={enabled ? disable : enable}
                        disabled={busy}
                        className="text-sm font-medium text-accent-primary hover:underline disabled:opacity-50"
                    >
                        {enabled ? 'Disable on this device' : 'Enable on this device'}
                    </button>
                </>
            )}
        </div>
    )
}
