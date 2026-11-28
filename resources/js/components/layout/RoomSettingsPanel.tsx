import { useEffect, useState } from 'react'
import { router } from '@inertiajs/react'
import { Toggle } from '@/components/ui/Toggle'
import {
    deleteRoom,
    fetchRoomNotificationDefaults,
    leaveRoom,
    resetRoomNotificationDefaults,
    updateRoom,
    updateRoomNotificationDefaults,
} from '@/services/api'
import { describeApiError } from '@/services/errorMessages'
import { APP_NOTIFICATION_DEFAULTS } from '@/types'
import type { ChannelNotificationCategory, NotificationToggleState, Room, RoomNotificationDefaults } from '@/types'

interface Props {
    room: Room
    currentUserId: string
    canManageRoom: boolean
    canDeleteRoom: boolean
    canManageNotificationDefaults: boolean
}

const NOTIFICATION_CATEGORY_ORDER: ChannelNotificationCategory[] = ['room_message', 'mention']
const NOTIFICATION_CATEGORY_LABELS: Record<ChannelNotificationCategory, string> = {
    room_message: 'Messages',
    mention: 'Mentions',
}

/**
 * The room's "Notification defaults" section — the fallback `{email,
 * in_app}` pair for the two channel-scoped categories (`room_message`,
 * `mention`) any member without their own channel override inherits. See
 * docs/notifications.md and ChannelNotificationPanel (the per-member,
 * per-channel override this backs up).
 */
function NotificationDefaultsSection({ roomId }: { roomId: string }) {
    const [defaults, setDefaults] = useState<RoomNotificationDefaults | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState<ChannelNotificationCategory | null>(null)

    useEffect(() => {
        fetchRoomNotificationDefaults(roomId)
            .then(setDefaults)
            .catch((e) => setError(describeApiError(e, 'Notification defaults')))
    }, [roomId])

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
            const updated = await updateRoomNotificationDefaults(roomId, { category, ...next })
            setDefaults(updated)
        } catch (e) {
            setError(describeApiError(e, 'Notification defaults'))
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
            const updated = await resetRoomNotificationDefaults(roomId, category)
            setDefaults(updated)
        } catch (e) {
            setError(describeApiError(e, 'Notification defaults'))
        } finally {
            setBusy(null)
        }
    }

    return (
        <section>
            <p className={labelClass}>Notification defaults</p>
            <p className="text-sm text-text-muted mb-3">
                The fallback members get for this room's channels unless they set their own override.
            </p>

            {!defaults && !error && <p className="text-sm text-text-muted">Loading…</p>}

            {defaults && (
                <div className="space-y-4">
                    {NOTIFICATION_CATEGORY_ORDER.map((category) => {
                        const override = defaults.defaults[category]
                        const current = override ?? APP_NOTIFICATION_DEFAULTS[category]
                        const isCustom = override !== null

                        return (
                            <div key={category} className="flex items-center justify-between gap-3">
                                <span className="text-sm text-text-secondary">{NOTIFICATION_CATEGORY_LABELS[category]}</span>

                                <div className="flex items-center gap-4">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-text-muted">In-app</span>
                                        <Toggle
                                            checked={current.in_app}
                                            disabled={!isCustom || busy === category}
                                            onChange={(checked) => setToggle(category, current, 'in_app', checked)}
                                            label={`In-app default for ${NOTIFICATION_CATEGORY_LABELS[category]}`}
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-text-muted">Email</span>
                                        <Toggle
                                            checked={current.email}
                                            disabled={!isCustom || busy === category}
                                            onChange={(checked) => setToggle(category, current, 'email', checked)}
                                            label={`Email default for ${NOTIFICATION_CATEGORY_LABELS[category]}`}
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

            {error && <p className="text-xs text-danger mt-1.5">{error}</p>}
        </section>
    )
}

type Section = 'save' | 'leave' | 'delete'

const labelClass = 'text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-2'
const inputClass =
    'w-full bg-third border border-sixth rounded px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary transition-colors duration-100'

/**
 * The room's settings, rendered inline in Channels/Show's main pane (see
 * ChannelSidebar's ⚙ button / Channels/Show's `mainView` state). Each section
 * only renders when the server said the viewer may use it — see
 * ChannelPageProps.can_manage_room/can_delete_room.
 */
export function RoomSettingsPanel({ room, currentUserId, canManageRoom, canDeleteRoom, canManageNotificationDefaults }: Props) {
    const [name, setName] = useState(room.name)
    const [iconUrl, setIconUrl] = useState(room.icon_url ?? '')
    const [saved, setSaved] = useState(false)
    const [confirmingLeave, setConfirmingLeave] = useState(false)
    const [deleteConfirmation, setDeleteConfirmation] = useState('')
    const [busy, setBusy] = useState<Section | null>(null)
    const [error, setError] = useState<{ section: Section; message: string } | null>(null)

    const isOwner = room.owner_id === currentUserId
    const errorFor = (section: Section) => (error?.section === section ? error.message : null)

    const run = async (section: Section, subject: string, action: () => Promise<void>) => {
        setBusy(section)
        setError(null)
        try {
            await action()
        } catch (e) {
            setError({ section, message: describeApiError(e, subject) })
        } finally {
            setBusy(null)
        }
    }

    const save = () =>
        run('save', 'Saving the room', async () => {
            await updateRoom(room.id, { name: name.trim(), icon_url: iconUrl.trim() || null })
            setSaved(true)
            router.reload()
        })

    const leave = () =>
        run('leave', 'Leaving the room', async () => {
            await leaveRoom(room.id)
            router.visit('/')
        })

    const remove = () =>
        run('delete', 'Deleting the room', async () => {
            await deleteRoom(room.id)
            router.visit('/')
        })

    return (
        <div className="flex-1 min-h-0 overflow-y-auto bg-primary px-6 py-6">
            <div className="max-w-2xl mx-auto space-y-8">
                {canManageRoom && (
                    <section>
                        <p className={labelClass}>Room name</p>
                        <input
                            aria-label="Room name"
                            value={name}
                            maxLength={100}
                            onChange={(e) => {
                                setName(e.target.value)
                                setSaved(false)
                            }}
                            className={inputClass}
                        />

                        <p className={`${labelClass} mt-4`}>Icon URL</p>
                        <input
                            aria-label="Icon URL"
                            value={iconUrl}
                            placeholder="https://example.com/icon.png"
                            onChange={(e) => {
                                setIconUrl(e.target.value)
                                setSaved(false)
                            }}
                            className={inputClass}
                        />

                        <div className="flex items-center gap-3 mt-4">
                            <button
                                onClick={save}
                                disabled={busy === 'save' || !name.trim()}
                                className="px-4 py-2 rounded bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {busy === 'save' ? 'Saving…' : 'Save'}
                            </button>
                            {saved && <span className="text-sm text-text-muted">Saved.</span>}
                        </div>
                        {errorFor('save') && <p className="text-xs text-danger mt-1.5">{errorFor('save')}</p>}
                    </section>
                )}

                <section>
                    <p className={labelClass}>Leave room</p>
                    {isOwner ? (
                        <p className="text-sm text-text-muted">
                            You own this room, so you can't leave it. Delete the room instead.
                        </p>
                    ) : confirmingLeave ? (
                        <div className="flex items-center gap-3">
                            <span className="text-sm text-text-secondary">Leave {room.name}?</span>
                            <button
                                onClick={leave}
                                disabled={busy === 'leave'}
                                className="px-4 py-2 rounded bg-danger text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {busy === 'leave' ? 'Leaving…' : 'Yes, leave'}
                            </button>
                            <button
                                onClick={() => setConfirmingLeave(false)}
                                disabled={busy === 'leave'}
                                className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                            >
                                Cancel
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => setConfirmingLeave(true)}
                            className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                        >
                            Leave room
                        </button>
                    )}
                    {errorFor('leave') && <p className="text-xs text-danger mt-1.5">{errorFor('leave')}</p>}
                </section>

                {canManageNotificationDefaults && <NotificationDefaultsSection roomId={room.id} />}

                {canDeleteRoom && (
                    <section className="rounded border border-danger/30 bg-danger/10 p-4">
                        <p className={labelClass}>Delete room</p>
                        <p className="text-sm text-text-secondary mb-3">
                            This permanently deletes the room, its channels, messages and attachments for everyone.
                            Type <span className="font-semibold text-text-primary">{room.name}</span> to confirm.
                        </p>
                        <div className="flex gap-2">
                            <input
                                aria-label="Type the room name to confirm"
                                value={deleteConfirmation}
                                onChange={(e) => setDeleteConfirmation(e.target.value)}
                                className={inputClass}
                            />
                            <button
                                onClick={remove}
                                disabled={deleteConfirmation !== room.name || busy === 'delete'}
                                className="px-4 py-2 rounded bg-danger text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
                            >
                                {busy === 'delete' ? 'Deleting…' : 'Delete room'}
                            </button>
                        </div>
                        {errorFor('delete') && <p className="text-xs text-danger mt-1.5">{errorFor('delete')}</p>}
                    </section>
                )}
            </div>
        </div>
    )
}
