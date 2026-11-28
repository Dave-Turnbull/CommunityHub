import { useEffect, useState } from 'react'
import { Toggle } from '@/components/ui/Toggle'
import {
    fetchChannelNotificationSettings,
    resetChannelNotificationSettings,
    updateChannelNotificationSettings,
} from '@/services/api'
import { describeApiError } from '@/services/errorMessages'
import type { ChannelNotificationCategory, ChannelNotificationSettings, NotificationToggleState } from '@/types'

interface Props {
    channelId: string
    onClose: () => void
}

const CATEGORY_ORDER: ChannelNotificationCategory[] = ['room_message', 'mention']
const CATEGORY_LABELS: Record<ChannelNotificationCategory, string> = {
    room_message: 'Messages',
    mention: 'Mentions',
}

/**
 * A member's own channel-scoped notification overrides (`room_message`,
 * `mention`) — see docs/notifications.md. Rendered by Channels/Show below
 * the channel header, when the header's 🔔 button is toggled on, mirroring
 * ChannelPermissionsPanel's 🔒 panel: Channels/Show absolutely-positions the
 * wrapper and owns open/closed state + click-outside-to-close; this
 * component only owns its own self-fetched data and form.
 *
 * Every member sees this button (unlike 🔒, which is permission-gated) — a
 * row with no override shows the room/app-wide `effective` values, greyed
 * out, with a "Customize" affordance that turns them into a live override.
 */
export function ChannelNotificationPanel({ channelId, onClose }: Props) {
    const [settings, setSettings] = useState<ChannelNotificationSettings | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState<ChannelNotificationCategory | null>(null)

    useEffect(() => {
        fetchChannelNotificationSettings(channelId)
            .then(setSettings)
            .catch((e) => setError(describeApiError(e, 'Notification settings')))
    }, [channelId])

    const setToggle = async (
        category: ChannelNotificationCategory,
        current: NotificationToggleState,
        field: 'email' | 'in_app',
        value: boolean
    ) => {
        setBusy(category)
        setError(null)
        try {
            const next = { ...current, [field]: value }
            const updated = await updateChannelNotificationSettings(channelId, { category, ...next })
            setSettings(updated)
        } catch (e) {
            setError(describeApiError(e, 'Notification settings'))
        } finally {
            setBusy(null)
        }
    }

    const customize = (category: ChannelNotificationCategory, current: NotificationToggleState) =>
        setToggle(category, current, 'in_app', current.in_app)

    const reset = async (category: ChannelNotificationCategory) => {
        setBusy(category)
        setError(null)
        try {
            const updated = await resetChannelNotificationSettings(channelId, category)
            setSettings(updated)
        } catch (e) {
            setError(describeApiError(e, 'Notification settings'))
        } finally {
            setBusy(null)
        }
    }

    return (
        <div className="px-4 py-4 border-b border-third bg-second max-h-[70vh] overflow-y-auto">
            <h2 className="text-sm font-semibold text-text-primary mb-1">Channel notifications</h2>
            <p className="text-xs text-text-muted mb-3">
                Override how this channel notifies you. Rows left alone follow the room's default.
            </p>

            {!settings && !error && <p className="text-sm text-text-muted">Loading…</p>}

            {settings && (
                <div className="space-y-4 mb-2">
                    {CATEGORY_ORDER.map((category) => {
                        const override = settings.overrides[category]
                        const current = override ?? settings.effective[category]
                        const isCustom = override !== null

                        return (
                            <div key={category} className="flex items-center justify-between gap-3">
                                <span className="text-sm text-text-secondary">{CATEGORY_LABELS[category]}</span>

                                <div className="flex items-center gap-4">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-text-muted">In-app</span>
                                        <Toggle
                                            checked={current.in_app}
                                            disabled={!isCustom || busy === category}
                                            onChange={(checked) => setToggle(category, current, 'in_app', checked)}
                                            label={`In-app notifications for ${CATEGORY_LABELS[category]}`}
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-text-muted">Email</span>
                                        <Toggle
                                            checked={current.email}
                                            disabled={!isCustom || busy === category}
                                            onChange={(checked) => setToggle(category, current, 'email', checked)}
                                            label={`Email notifications for ${CATEGORY_LABELS[category]}`}
                                        />
                                    </div>

                                    {isCustom ? (
                                        <button
                                            onClick={() => reset(category)}
                                            disabled={busy === category}
                                            className="text-xs text-text-muted hover:text-text-primary underline disabled:opacity-50"
                                        >
                                            Reset to default
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => customize(category, current)}
                                            disabled={busy === category}
                                            className="text-xs text-accent-primary hover:text-accent-secondary underline disabled:opacity-50"
                                        >
                                            Customize
                                        </button>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            {error && <p className="text-xs text-danger mb-3">{error}</p>}

            <div className="flex gap-2 mt-2">
                <button
                    onClick={onClose}
                    className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                >
                    Close
                </button>
            </div>
        </div>
    )
}
