import { useEffect, useState } from 'react'
import { clsx } from 'clsx'
import { TriStateToggle } from '@/components/notifications/TriStateToggle'
import { fetchChannelNotificationPreferences, updateChannelNotificationPreference } from '@/services/api'
import { describeApiError } from '@/services/errorMessages'
import { CHANNEL_SCOPED_NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_LABELS } from '@/types'
import type { ChannelScopedNotificationCategory, ChannelNotificationPreference } from '@/types'

interface Props {
    channelId: string
    pushEnabled: boolean
    onClose: () => void
}

/**
 * A user's own per-channel notification overrides for room_message/mention
 * — the top layer of the resolution chain (see docs/notifications.md's
 * "Preference layers"). Self-fetching on mount, same data-loading shape as
 * RoomSettingsPanel's Bans/Notifications tabs; opened/closed the same way
 * Channels/Show toggles ChannelPermissionsPanel (absolutely positioned
 * below the channel header, closes on outside click or a second press of
 * the trigger button) — but via its own bell button, independent of the
 * lock button's panel.
 */
export function ChannelNotificationPreferencesPanel({ channelId, pushEnabled, onClose }: Props) {
    const [preferences, setPreferences] = useState<ChannelNotificationPreference[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [savingKey, setSavingKey] = useState<string | null>(null)

    useEffect(() => {
        let cancelled = false

        fetchChannelNotificationPreferences(channelId)
            .then((list) => {
                if (cancelled) return
                setPreferences(list)
                setError(null)
            })
            .catch((e) => {
                if (!cancelled) setError(describeApiError(e, 'Loading your notification preferences for this channel'))
            })

        return () => { cancelled = true }
    }, [channelId])

    const preferenceFor = (category: ChannelScopedNotificationCategory): ChannelNotificationPreference =>
        preferences?.find((p) => p.category === category) ?? { category, in_app: null, push: null }

    const setDelivery = async (category: ChannelScopedNotificationCategory, field: 'in_app' | 'push', value: boolean | null) => {
        const next = { ...preferenceFor(category), [field]: value }
        const key = `${category}:${field}`

        setSavingKey(key)
        setError(null)
        try {
            const saved = await updateChannelNotificationPreference(channelId, next)
            setPreferences((current) => {
                const others = (current ?? []).filter((p) => p.category !== category)
                return [...others, { category, in_app: saved.in_app, push: saved.push }]
            })
        } catch (e) {
            setError(describeApiError(e, 'Updating your notification preference'))
        } finally {
            setSavingKey(null)
        }
    }

    return (
        <div className="px-4 py-4 border-b border-third bg-second max-h-[70vh] overflow-y-auto">
            <h2 className="text-sm font-semibold text-text-primary mb-1">Notifications for this channel</h2>
            <p className="text-sm text-text-muted mb-4">
                Override your own notification delivery for this channel. "Default" falls back to your
                account-wide preference, then this room's default, then the app default.
            </p>

            {error && <p className="text-xs text-danger mb-3">{error}</p>}

            {preferences === null && !error ? (
                <p className="text-sm text-text-muted">Loading…</p>
            ) : (
                <div className="bg-third rounded-lg divide-y divide-fifth mb-4">
                    <div className={clsx('grid gap-4 px-4 py-2.5 text-xxs font-semibold uppercase tracking-wide text-text-muted', pushEnabled ? 'grid-cols-[1fr,auto,auto]' : 'grid-cols-[1fr,auto]')}>
                        <span>Category</span>
                        <span>In-app</span>
                        {pushEnabled && <span>Push</span>}
                    </div>

                    {CHANNEL_SCOPED_NOTIFICATION_CATEGORIES.map((category) => {
                        const current = preferenceFor(category)
                        const label = NOTIFICATION_CATEGORY_LABELS[category]

                        return (
                            <div key={category} className={clsx('grid gap-4 items-center px-4 py-3', pushEnabled ? 'grid-cols-[1fr,auto,auto]' : 'grid-cols-[1fr,auto]')}>
                                <p className="text-sm font-medium text-text-primary">{label}</p>

                                <TriStateToggle
                                    label={`${label} — In-app`}
                                    value={current.in_app}
                                    disabled={savingKey === `${category}:in_app`}
                                    onChange={(value) => void setDelivery(category, 'in_app', value)}
                                />
                                {pushEnabled && (
                                    <TriStateToggle
                                        label={`${label} — Push`}
                                        value={current.push}
                                        disabled={savingKey === `${category}:push`}
                                        onChange={(value) => void setDelivery(category, 'push', value)}
                                    />
                                )}
                            </div>
                        )
                    })}
                </div>
            )}

            {pushEnabled && (
                <p className="text-xs text-text-muted mb-4">
                    Push applies to every device where you've enabled push notifications.
                </p>
            )}

            <button
                onClick={onClose}
                className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
            >
                Close
            </button>
        </div>
    )
}
