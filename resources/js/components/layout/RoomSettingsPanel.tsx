import { useEffect, useState } from 'react'
import { clsx } from 'clsx'
import { router } from '@inertiajs/react'
import { Trash2 } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { AvatarUploadControl } from '@/components/ui/AvatarUploadControl'
import { Tabs } from '@/components/ui/Tabs'
import { RoomRolesPanel } from '@/components/roles/RoomRolesPanel'
import { TriStateToggle } from '@/components/notifications/TriStateToggle'
import {
    createCustomEmoji, deleteCustomEmoji, deleteRoom, fetchRoomBans, fetchRoomNotificationDefaults,
    leaveRoom, reapplyRoomCeiling, unbanRoomMember, updateRoom, updateRoomNotificationDefault,
} from '@/services/api'
import { describeApiError } from '@/services/errorMessages'
import { CHANNEL_SCOPED_NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_LABELS } from '@/types'
import type { TabItem } from '@/components/ui/Tabs'
import type { ChannelScopedNotificationCategory, CustomEmoji, Room, RoomBan, RoomNotificationDefault } from '@/types'

interface Props {
    room: Room
    currentUserId: string
    canManageRoom: boolean
    canDeleteRoom: boolean
    canManageRoles: boolean
    canBanMembers: boolean
    canManageNotificationDefaults: boolean
    canReapplyCeiling: boolean
    canManageEmojis?: boolean
    customEmojis?: CustomEmoji[]
    pushEnabled: boolean
}

type Section = 'save' | 'leave' | 'delete' | 'reapplyCeiling'

const labelClass = 'text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-2'
const inputClass =
    'w-full bg-third border border-sixth rounded px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary transition-colors duration-100'

/**
 * The room's ban list with a per-row Unban, the Bans tab's whole content.
 * Self-fetching on mount — Radix only mounts a tab's content once that tab
 * is selected, so this never costs a request for a viewer who never opens
 * it. A row whose unban call 403s (the banned user outranks the viewer)
 * stays put with an inline error; see docs/roles-and-permissions.md's
 * "Listing bans".
 */
function RoomBansSection({ roomId }: { roomId: string }) {
    const [bans, setBans] = useState<RoomBan[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [unbanningId, setUnbanningId] = useState<string | null>(null)

    useEffect(() => {
        let cancelled = false

        fetchRoomBans(roomId)
            .then((list) => {
                if (cancelled) return
                setBans(list)
                setError(null)
            })
            .catch((e) => {
                if (!cancelled) setError(describeApiError(e, 'Loading the ban list'))
            })

        return () => { cancelled = true }
    }, [roomId])

    const unban = async (ban: RoomBan) => {
        setUnbanningId(ban.user.id)
        setError(null)
        try {
            await unbanRoomMember(roomId, ban.user.id)
            setBans((current) => current?.filter((b) => b.id !== ban.id) ?? null)
        } catch (e) {
            setError(describeApiError(e, `Unbanning ${ban.user.display_name}`))
        } finally {
            setUnbanningId(null)
        }
    }

    return (
        <section>
            <p className={labelClass}>Banned{bans ? ` — ${bans.length}` : ''}</p>

            {error && <p className="text-xs text-danger mb-2">{error}</p>}
            {bans === null && !error && <p className="text-sm text-text-muted">Loading…</p>}
            {bans && bans.length === 0 && <p className="text-sm text-text-muted">No one is banned.</p>}

            {bans?.map((ban) => (
                <div key={ban.id} className="flex items-center gap-2 py-1.5 rounded hover:bg-fifth">
                    <Avatar user={{ ...ban.user, status: 'offline' }} size="sm" />
                    <p className="min-w-0 flex-1 text-sm text-text-secondary truncate leading-tight">
                        {ban.user.display_name}
                    </p>
                    <button
                        type="button"
                        onClick={() => unban(ban)}
                        disabled={unbanningId === ban.user.id}
                        className="px-3 py-1 rounded bg-fifth hover:bg-sixth text-text-secondary text-xs font-medium transition-colors duration-100 disabled:opacity-50"
                    >
                        Unban
                    </button>
                </div>
            ))}
        </section>
    )
}

/**
 * The room's default {in_app, push} per room-relevant category — a middle
 * layer between NotificationPreference::DEFAULTS and a member's own global
 * override (see docs/notifications.md's "Preference layers"). Self-fetching
 * on mount, same shape as RoomBansSection above. Default/On/Off per
 * delivery; a member's own channel override or global preference still
 * wins over whatever is set here. No email column — neither room_message
 * nor mention is email-supported (see NOTIFICATION_EMAIL_SUPPORTED).
 */
function RoomNotificationDefaultsSection({ roomId, pushEnabled }: { roomId: string; pushEnabled: boolean }) {
    const [defaults, setDefaults] = useState<RoomNotificationDefault[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [savingKey, setSavingKey] = useState<string | null>(null)

    useEffect(() => {
        let cancelled = false

        fetchRoomNotificationDefaults(roomId)
            .then((list) => {
                if (cancelled) return
                setDefaults(list)
                setError(null)
            })
            .catch((e) => {
                if (!cancelled) setError(describeApiError(e, 'Loading the room notification defaults'))
            })

        return () => { cancelled = true }
    }, [roomId])

    const defaultFor = (category: ChannelScopedNotificationCategory): RoomNotificationDefault =>
        defaults?.find((d) => d.category === category) ?? { category, in_app: null, push: null }

    const setDelivery = async (category: ChannelScopedNotificationCategory, field: 'in_app' | 'push', value: boolean | null) => {
        const next = { ...defaultFor(category), [field]: value }
        const key = `${category}:${field}`

        setSavingKey(key)
        setError(null)
        try {
            const saved = await updateRoomNotificationDefault(roomId, next)
            setDefaults((current) => {
                const others = (current ?? []).filter((d) => d.category !== category)
                return [...others, { category, in_app: saved.in_app, push: saved.push }]
            })
        } catch (e) {
            setError(describeApiError(e, 'Updating the room notification default'))
        } finally {
            setSavingKey(null)
        }
    }

    if (defaults === null && !error) {
        return <p className="text-sm text-text-muted">Loading…</p>
    }

    return (
        <section>
            <p className={labelClass}>Notification defaults</p>
            <p className="text-sm text-text-muted mb-4">
                Set this room's default notification delivery per category for members who haven't
                set their own preference. A member's own setting — at the channel level or globally —
                always takes priority over this.
            </p>

            {error && <p className="text-xs text-danger mb-3">{error}</p>}

            <div className="bg-second rounded-lg divide-y divide-fifth">
                <div className={clsx('grid gap-4 px-4 py-2.5 text-xxs font-semibold uppercase tracking-wide text-text-muted', pushEnabled ? 'grid-cols-[1fr,auto,auto]' : 'grid-cols-[1fr,auto]')}>
                    <span>Category</span>
                    <span>In-app</span>
                    {pushEnabled && <span>Push</span>}
                </div>

                {CHANNEL_SCOPED_NOTIFICATION_CATEGORIES.map((category) => {
                    const current = defaultFor(category)
                    const label = NOTIFICATION_CATEGORY_LABELS[category]

                    return (
                        <div key={category} className={clsx('grid gap-4 items-center px-4 py-3', pushEnabled ? 'grid-cols-[1fr,auto,auto]' : 'grid-cols-[1fr,auto]')}>
                            <p className="text-sm font-medium text-text-primary">{label}</p>

                            <TriStateToggle
                                label={`${label} — In-app default`}
                                value={current.in_app}
                                disabled={savingKey === `${category}:in_app`}
                                onChange={(value) => void setDelivery(category, 'in_app', value)}
                            />
                            {pushEnabled && (
                                <TriStateToggle
                                    label={`${label} — Push default`}
                                    value={current.push}
                                    disabled={savingKey === `${category}:push`}
                                    onChange={(value) => void setDelivery(category, 'push', value)}
                                />
                            )}
                        </div>
                    )
                })}
            </div>

            {pushEnabled && (
                <p className="text-xs text-text-muted mt-2">
                    Push applies to every device where you've enabled push notifications.
                </p>
            )}
        </section>
    )
}

/**
 * The room's custom emoji set, the Emojis tab's whole content — a list
 * (name, preview, per-row delete) plus an add form. Takes its initial list
 * from ChannelPageProps.custom_emojis (already eager-loaded by
 * Web\ChannelController::show) rather than self-fetching, since that prop
 * exists for every viewer regardless of this tab, unlike RoomBansSection/
 * RoomRolesPanel's self-fetch.
 */
function RoomEmojisSection({ roomId, initial }: { roomId: string; initial: CustomEmoji[] }) {
    const [emojis, setEmojis] = useState(initial)
    const [name, setName] = useState('')
    const [imageUrl, setImageUrl] = useState('')
    const [adding, setAdding] = useState(false)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const add = async () => {
        setAdding(true)
        setError(null)
        try {
            const emoji = await createCustomEmoji(roomId, name.trim(), imageUrl.trim())
            setEmojis((current) => [...current, emoji])
            setName('')
            setImageUrl('')
        } catch (e) {
            setError(describeApiError(e, 'Adding the emoji'))
        } finally {
            setAdding(false)
        }
    }

    const remove = async (emoji: CustomEmoji) => {
        setDeletingId(emoji.id)
        setError(null)
        try {
            await deleteCustomEmoji(roomId, emoji.id)
            setEmojis((current) => current.filter((e) => e.id !== emoji.id))
        } catch (e) {
            setError(describeApiError(e, `Deleting :${emoji.name}:`))
        } finally {
            setDeletingId(null)
        }
    }

    return (
        <div className="space-y-6">
            <section>
                <p className={labelClass}>Emojis{emojis.length ? ` — ${emojis.length}` : ''}</p>

                {emojis.length === 0 && <p className="text-sm text-text-muted">No custom emojis yet.</p>}

                {emojis.map((emoji) => (
                    <div key={emoji.id} className="flex items-center gap-2 py-1.5 rounded hover:bg-fifth">
                        <img src={emoji.image_url} alt={emoji.name} className="w-6 h-6 rounded object-contain flex-shrink-0" />
                        <p className="min-w-0 flex-1 text-sm text-text-secondary truncate leading-tight">:{emoji.name}:</p>
                        <button
                            type="button"
                            onClick={() => remove(emoji)}
                            disabled={deletingId === emoji.id}
                            aria-label={`Delete :${emoji.name}:`}
                            className="p-1.5 rounded hover:bg-sixth text-text-muted hover:text-danger transition-colors duration-100 disabled:opacity-50"
                        >
                            <Trash2 className="w-4 h-4" />
                        </button>
                    </div>
                ))}
            </section>

            <section>
                <p className={labelClass}>Add emoji</p>
                <div className="flex items-center gap-2">
                    <input
                        aria-label="Emoji name"
                        placeholder="name"
                        value={name}
                        maxLength={32}
                        onChange={(e) => setName(e.target.value)}
                        className={inputClass}
                    />
                    <input
                        aria-label="Emoji image URL"
                        placeholder="https://example.com/emoji.png"
                        value={imageUrl}
                        maxLength={2048}
                        onChange={(e) => setImageUrl(e.target.value)}
                        className={inputClass}
                    />
                    <button
                        onClick={add}
                        disabled={adding || !name.trim() || !imageUrl.trim()}
                        className="px-4 py-2 rounded bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
                    >
                        {adding ? 'Adding…' : 'Add'}
                    </button>
                </div>
                <p className="text-xs text-text-muted mt-1.5">
                    Lowercase letters, numbers and underscores only.
                </p>
                {error && <p className="text-xs text-danger mt-1.5">{error}</p>}
            </section>
        </div>
    )
}

/**
 * The room's settings, rendered inline in Channels/Show's main pane (see
 * ChannelSidebar's settings button / Channels/Show's `mainView` state).
 * Tabbed: "Overview" (name/icon, leave, delete — each section gated by
 * ChannelPageProps.can_manage_room/can_delete_room/ownership), "Roles" and
 * "Bans" — the last two only existing for a viewer who may manage roles or
 * ban, respectively.
 */
export function RoomSettingsPanel({
    room, currentUserId, canManageRoom, canDeleteRoom, canManageRoles, canBanMembers, canManageNotificationDefaults,
    canReapplyCeiling, canManageEmojis, customEmojis, pushEnabled,
}: Props) {
    const [name, setName] = useState(room.name)
    const [iconUrl, setIconUrl] = useState(room.icon_url ?? '')
    const [saved, setSaved] = useState(false)
    const [confirmingLeave, setConfirmingLeave] = useState(false)
    const [deleteConfirmation, setDeleteConfirmation] = useState('')
    const [confirmingReapplyCeiling, setConfirmingReapplyCeiling] = useState(false)
    const [reapplied, setReapplied] = useState(false)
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

    const reapplyCeiling = () =>
        run('reapplyCeiling', 'Reapplying the server ceiling', async () => {
            await reapplyRoomCeiling(room.id)
            setConfirmingReapplyCeiling(false)
            setReapplied(true)
            router.reload()
        })

    const overview = (
        <div className="space-y-8">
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
                    <AvatarUploadControl
                        purpose="room"
                        targetId={room.id}
                        onUploaded={(url) => {
                            setIconUrl(url)
                            setSaved(false)
                        }}
                        className="mt-2"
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

            {canReapplyCeiling && (
                <section className="rounded border border-danger/30 bg-danger/10 p-4">
                    <p className={labelClass}>Reapply server ceiling</p>
                    <p className="text-sm text-text-secondary mb-3">
                        Recomputes this room's permission ceiling from its current Owner's server roles, and
                        immediately revokes any permission or channel-creation category any of this room's roles —
                        including Owner — now hold beyond it.
                    </p>
                    {confirmingReapplyCeiling ? (
                        <div className="flex items-center gap-3">
                            <span className="text-sm text-text-secondary">Reapply the ceiling now?</span>
                            <button
                                onClick={reapplyCeiling}
                                disabled={busy === 'reapplyCeiling'}
                                className="px-4 py-2 rounded bg-danger text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {busy === 'reapplyCeiling' ? 'Reapplying…' : 'Yes, reapply'}
                            </button>
                            <button
                                onClick={() => setConfirmingReapplyCeiling(false)}
                                disabled={busy === 'reapplyCeiling'}
                                className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                            >
                                Cancel
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => {
                                setConfirmingReapplyCeiling(true)
                                setReapplied(false)
                            }}
                            className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                        >
                            Reapply server ceiling
                        </button>
                    )}
                    {reapplied && !confirmingReapplyCeiling && (
                        <span className="text-sm text-text-muted ml-3">Reapplied.</span>
                    )}
                    {errorFor('reapplyCeiling') && <p className="text-xs text-danger mt-1.5">{errorFor('reapplyCeiling')}</p>}
                </section>
            )}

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
    )

    const tabs: TabItem[] = [{ value: 'overview', label: 'Overview', content: overview }]

    if (canManageRoles) {
        tabs.push({ value: 'roles', label: 'Roles', content: <RoomRolesPanel room={room} /> })
    }

    if (canBanMembers) {
        tabs.push({ value: 'bans', label: 'Bans', content: <RoomBansSection roomId={room.id} /> })
    }

    if (canManageNotificationDefaults) {
        tabs.push({
            value: 'notifications',
            label: 'Notifications',
            content: <RoomNotificationDefaultsSection roomId={room.id} pushEnabled={pushEnabled} />,
        })
    }

    if (canManageEmojis) {
        tabs.push({ value: 'emojis', label: 'Emojis', content: <RoomEmojisSection roomId={room.id} initial={customEmojis ?? []} /> })
    }

    return (
        <div className="flex-1 min-h-0 overflow-y-auto bg-primary px-6 py-6">
            <div className="max-w-2xl mx-auto">
                <Tabs tabs={tabs} />
            </div>
        </div>
    )
}
