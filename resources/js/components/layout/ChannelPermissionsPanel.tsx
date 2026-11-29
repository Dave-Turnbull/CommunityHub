import { useState } from 'react'
import { router } from '@inertiajs/react'
import { Toggle } from '@/components/ui/Toggle'
import { TriStateOverride } from '@/components/roles/TriStateOverride'
import type { OverrideState } from '@/components/roles/TriStateOverride'
import { deleteChannel, reorderChannels, updateChannel, updateChannelPermissions } from '@/services/api'
import { overridablePermissionsFor } from '@/services/channelTypes'
import { describeApiError } from '@/services/errorMessages'
import { useChannels } from '@/stores'
import { PERMISSION_LABELS } from '@/types'
import type { Channel, PermissionKey, Role } from '@/types'

interface Props {
    channel: Channel
    roomRoles: Role[]
    // ManageChannelVisibility — the visibility/override grid. Separate gate
    // from canManageChannel below; an actor can hold either without the
    // other (see Api\ChannelController::update's split authorization).
    canManageVisibility: boolean
    // ManageChannels (can_manage_channels) — the rename/reorder/delete
    // section.
    canManageChannel: boolean
    onUpdated: (channel: Channel) => void
    onClose: () => void
}

type OverrideMap = Record<string, Partial<Record<PermissionKey, OverrideState>>>

function initialOverrides(channel: Channel): OverrideMap {
    const map: OverrideMap = {}
    for (const override of channel.permission_overrides ?? []) {
        map[override.role_id] ??= {}
        map[override.role_id][override.permission] = override.allowed ? 'allow' : 'deny'
    }
    return map
}

/**
 * A channel's own settings, in two independently-gated halves.
 *
 * `canManageChannel` (ManageChannels) shows the "Channel" section — rename,
 * move up/down within the channel's type group, and delete behind a
 * confirmation step. These reuse the same updateChannel/reorderChannels/
 * deleteChannel endpoints and the same `useChannels` store updates the
 * sidebar reads from.
 *
 * `canManageVisibility` (ManageChannelVisibility) shows everything below:
 * a channel's role-based permissions — who can see it (existing
 * `channel_role_visibility`) and, per role, whether a curated set of
 * room-tier permissions is force-allowed/denied here specifically instead
 * of just inheriting the room-wide grant (see PermissionChecker::
 * canInChannel and Permission::channelOverridableCases()). One panel, one
 * save — both fields go to Api\ChannelController::update together, in the
 * same transaction.
 *
 * Only the permissions this channel's *type* actually supports are shown
 * (overridablePermissionsFor) — e.g. Vote never appears on a plain text
 * channel, Comment never appears where the channel type has no comment
 * feature at all — so the grid never offers a toggle that would silently do
 * nothing.
 *
 * Rendered by Channels/Show below the channel header, when the header's lock
 * button is toggled on — that button shows when the viewer holds *either*
 * permission, not just ManageChannelVisibility.
 * Not a modal, and not a Radix Popover either.
 * Channels/Show absolutely-positions the wrapper around this component
 * (`top-full` off a `relative` header), so it reads visually as sitting
 * right below the title, above the channel content, without actually
 * pushing that content down. Channels/Show owns the open/closed state and
 * the click-outside-to-close behavior; this component only owns the form.
 */
export function ChannelPermissionsPanel({
    channel, roomRoles, canManageVisibility, canManageChannel, onUpdated, onClose,
}: Props) {
    const [visible, setVisible] = useState<Set<string>>(
        new Set((channel.visibility_roles ?? []).map((r) => r.id))
    )
    const [overrides, setOverrides] = useState<OverrideMap>(() => initialOverrides(channel))
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [name, setName] = useState(channel.name)
    const [renaming, setRenaming] = useState(false)
    const [confirmingDelete, setConfirmingDelete] = useState(false)
    const [channelError, setChannelError] = useState<string | null>(null)

    // The `?? []` has to sit outside the selector — returning a fresh array
    // from it would be a new snapshot on every render, which zustand reads as
    // a change and re-renders forever.
    const list = useChannels((s) => s.channels[channel.room_id]) ?? []
    const { setChannels, updateChannel: storeUpdateChannel, removeChannel } = useChannels()

    const overridablePermissions = overridablePermissionsFor(channel.type)

    // Reordering is within the channel's own type group, because that's how
    // ChannelSidebar groups rows — "up" means "above the next channel of the
    // same type", not "above whatever row happens to be above it".
    const group = list.filter((c) => c.type === channel.type)
    const groupIndex = group.findIndex((c) => c.id === channel.id)
    const canMoveUp = groupIndex > 0
    const canMoveDown = groupIndex !== -1 && groupIndex < group.length - 1

    const rename = async () => {
        const next = name.trim()
        if (!next || next === channel.name) return

        setRenaming(true)
        setChannelError(null)
        try {
            const updated = await updateChannel(channel.id, { name: next })
            storeUpdateChannel(channel.room_id, { ...channel, ...updated })
            onUpdated({ ...channel, ...updated })
        } catch (e) {
            setChannelError(describeApiError(e, 'Renaming the channel'))
        } finally {
            setRenaming(false)
        }
    }

    const move = async (direction: -1 | 1) => {
        const neighbor = group[groupIndex + direction]
        if (!neighbor) return

        const reordered = [...list]
        const a = reordered.findIndex((c) => c.id === channel.id)
        const b = reordered.findIndex((c) => c.id === neighbor.id)
        ;[reordered[a], reordered[b]] = [reordered[b], reordered[a]]

        setChannelError(null)
        try {
            await reorderChannels(channel.room_id, reordered.map((c) => c.id))
            setChannels(channel.room_id, reordered.map((c, position) => ({ ...c, position })))
        } catch (e) {
            setChannelError(describeApiError(e, 'Reordering channels'))
        }
    }

    const remove = async () => {
        setChannelError(null)
        try {
            await deleteChannel(channel.id)
            removeChannel(channel.room_id, channel.id)
            router.visit(`/rooms/${channel.room_id}`)
        } catch (e) {
            setChannelError(describeApiError(e, 'Deleting the channel'))
        }
    }

    const toggleVisible = (roleId: string) => {
        setVisible((set) => {
            const next = new Set(set)
            next.has(roleId) ? next.delete(roleId) : next.add(roleId)
            return next
        })
    }

    const setOverride = (roleId: string, permission: PermissionKey, value: OverrideState) => {
        setOverrides((map) => ({
            ...map,
            [roleId]: { ...map[roleId], [permission]: value },
        }))
    }

    const save = async () => {
        setSaving(true)
        setError(null)
        try {
            const permission_overrides = Object.entries(overrides).flatMap(([role_id, permissions]) =>
                Object.entries(permissions)
                    .filter(([, state]) => state !== 'inherit')
                    .map(([permission, state]) => ({
                        role_id,
                        permission: permission as PermissionKey,
                        allowed: state === 'allow',
                    }))
            )

            const updated = await updateChannelPermissions(channel.id, {
                visibility_role_ids: Array.from(visible),
                permission_overrides,
            })
            onUpdated(updated)
            onClose()
        } catch (e: any) {
            setError(e.response?.data?.message ?? 'Could not update channel permissions.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="px-4 py-4 border-b border-third bg-second max-h-[70vh] overflow-y-auto">
            <h2 className="text-sm font-semibold text-text-primary mb-1">Channel settings</h2>

            {canManageChannel && (
                <>
                    <p className="text-xs text-text-muted mb-2 mt-3 font-semibold uppercase tracking-wider">Channel</p>

                    <div className="flex gap-2 mb-3">
                        <input
                            aria-label="Channel name"
                            value={name}
                            maxLength={100}
                            onChange={(e) => setName(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') void rename() }}
                            className="flex-1 bg-third border border-sixth rounded px-3 py-2 text-sm text-text-primary focus:outline-none focus:border-accent-primary transition-colors duration-100"
                        />
                        <button
                            onClick={rename}
                            disabled={renaming || !name.trim() || name.trim() === channel.name}
                            className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {renaming ? 'Renaming…' : 'Rename'}
                        </button>
                    </div>

                    <div className="flex gap-2 mb-3">
                        <button
                            onClick={() => void move(-1)}
                            disabled={!canMoveUp}
                            className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Move up
                        </button>
                        <button
                            onClick={() => void move(1)}
                            disabled={!canMoveDown}
                            className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            Move down
                        </button>

                        {confirmingDelete ? (
                            <>
                                <button
                                    onClick={remove}
                                    className="ml-auto px-4 py-2 rounded bg-danger text-inverse text-sm font-medium transition-colors duration-100"
                                >
                                    Yes, delete
                                </button>
                                <button
                                    onClick={() => setConfirmingDelete(false)}
                                    className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                                >
                                    Keep channel
                                </button>
                            </>
                        ) : (
                            <button
                                onClick={() => setConfirmingDelete(true)}
                                className="ml-auto px-4 py-2 rounded bg-fifth hover:bg-sixth text-danger text-sm font-medium transition-colors duration-100"
                            >
                                Delete channel
                            </button>
                        )}
                    </div>

                    {confirmingDelete && (
                        <p className="text-xs text-text-muted mb-3">
                            Deleting #{channel.name} permanently removes the channel and its messages.
                        </p>
                    )}
                    {channelError && <p className="text-xs text-danger mb-3">{channelError}</p>}
                </>
            )}

            {canManageVisibility && (
                <>
            <p className="text-xs text-text-muted mb-2 mt-3 font-semibold uppercase tracking-wider">Visible to</p>
            <p className="text-xs text-text-muted mb-3">
                Restrict this channel to specific roles. Leave every role off to keep it visible to everyone
                in the room. A role that outranks you can't be excluded.
            </p>
            <div className="space-y-2 mb-4">
                {roomRoles.map((role) => (
                    <div key={role.id} className="flex items-center gap-3">
                        <Toggle checked={visible.has(role.id)} onChange={() => toggleVisible(role.id)} label={role.name} />
                        <span className="text-sm text-text-secondary">{role.name}</span>
                    </div>
                ))}
            </div>

            {overridablePermissions.length > 0 && (
                <>
                    <p className="text-xs text-text-muted mb-2 font-semibold uppercase tracking-wider">
                        Permission overrides
                    </p>
                    <p className="text-xs text-text-muted mb-3">
                        Override a role's room-wide permission just for this channel. "Inherit" (the default)
                        uses whatever the role is granted at the room level. You can only force a permission
                        Allow if you currently hold it yourself.
                    </p>
                    <div className="space-y-4 mb-4">
                        {roomRoles.map((role) => (
                            <div key={role.id}>
                                <p className="text-xs font-semibold text-text-secondary mb-1.5">{role.name}</p>
                                <div className="space-y-1.5">
                                    {overridablePermissions.map((permission) => (
                                        <div key={permission} className="flex items-center justify-between gap-3">
                                            <span className="text-xs text-text-muted">{PERMISSION_LABELS[permission]}</span>
                                            <TriStateOverride
                                                label={`${role.name} — ${PERMISSION_LABELS[permission]}`}
                                                value={overrides[role.id]?.[permission] ?? 'inherit'}
                                                onChange={(value) => setOverride(role.id, permission, value)}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {error && <p className="text-xs text-danger mb-3">{error}</p>}

            <div className="flex gap-2">
                <button
                    onClick={onClose}
                    className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                >
                    Cancel
                </button>
                <button
                    onClick={save}
                    disabled={saving}
                    className="px-4 py-2 rounded bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium transition-colors duration-100 disabled:opacity-50"
                >
                    {saving ? 'Saving…' : 'Save'}
                </button>
            </div>
                </>
            )}

            {!canManageVisibility && (
                <button
                    onClick={onClose}
                    className="px-4 py-2 rounded bg-fifth hover:bg-sixth text-text-secondary text-sm font-medium transition-colors duration-100"
                >
                    Close
                </button>
            )}
        </div>
    )
}
