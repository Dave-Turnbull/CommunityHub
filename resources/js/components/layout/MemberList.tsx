import { useState } from 'react'
import { router } from '@inertiajs/react'
import { MoreHorizontal } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { DropdownMenu } from '@/components/ui/DropdownMenu'
import { OwnerTransferModal } from '@/components/rooms/OwnerTransferModal'
import { NewConversationModal } from '@/components/messages/NewConversationModal'
import { banRoomMember, kickRoomMember, OwnerTransferRequiredError, resolveConversation } from '@/services/api'
import { resolvePresence, usePresence } from '@/stores'
import type { RoomMember, User } from '@/types'

interface Props {
    members: RoomMember[]
    // The per-member action menu is opt-in on room context — only
    // Channels/Show passes these; DM member lists have no room to act
    // against.
    roomId?: string
    currentUserId?: string
    canManageMembers?: boolean
    canBanMembers?: boolean
}

export function MemberList({ members, roomId, currentUserId, canManageMembers, canBanMembers }: Props) {
    const statuses = usePresence((s) => s.statuses)
    const rosterLoaded = usePresence((s) => s.rosterLoaded)
    const [pendingTransfer, setPendingTransfer] = useState<{ action: 'kick' | 'ban'; userId: string; message: string } | null>(null)
    const [busy, setBusy] = useState(false)
    const [dmTarget, setDmTarget] = useState<User | null>(null)

    // resolvePresence, not a raw statuses[...] read — once the roster has
    // loaded, a member with no live presence entry is not connected and
    // renders offline regardless of their seeded `status` column (the fix
    // this store derivation exists for). Before the roster loads, this
    // still falls back to the seeded prop to avoid an offline flash.
    const resolvedFor = (m: RoomMember) =>
        resolvePresence(
            statuses,
            rosterLoaded,
            m.user_id,
            {
                status: m.user?.status ?? 'offline',
                customStatus: m.user?.custom_status ?? null,
                customStatusColor: m.user?.custom_status_color ?? null,
            },
            m.user_id === currentUserId,
        )

    const isOnline = (m: RoomMember) => resolvedFor(m).status !== 'offline'

    const online  = members.filter(isOnline)
    const offline = members.filter((m) => !isOnline(m))

    const runAction = async (action: 'kick' | 'ban', userId: string, confirmOwnerTransfer = false) => {
        if (!roomId) return
        setBusy(true)
        try {
            if (action === 'kick') {
                await kickRoomMember(roomId, userId, confirmOwnerTransfer)
            } else {
                await banRoomMember(roomId, userId, confirmOwnerTransfer)
            }
            setPendingTransfer(null)
            router.reload()
        } catch (e) {
            if (e instanceof OwnerTransferRequiredError) {
                setPendingTransfer({ action, userId, message: e.message })
            }
        } finally {
            setBusy(false)
        }
    }

    // An existing 1:1 conversation is navigated to directly; otherwise the
    // normal new-conversation flow opens with the target pre-picked, since a
    // conversation only exists once its first message is sent (see
    // NewConversationModal). A failed resolve falls through to that same
    // modal rather than dead-ending — it surfaces the error itself on the
    // retry the modal performs.
    const startDirectMessage = async (user: User) => {
        try {
            const { existing } = await resolveConversation([user.id])
            if (existing) {
                router.visit(`/conversations/${existing.id}`)
                return
            }
        } catch {
            // fall through
        }

        setDmTarget(user)
    }

    const group = (list: RoomMember[], label: string, dim = false) => {
        if (!list.length) return null

        return (
            <div className="mb-4">
                <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    {label} — {list.length}
                </p>

                {list.map((m) => {
                    if (!m.user) return null

                    const resolved = resolvedFor(m)
                    const status = resolved.status
                    const customStatus = resolved.customStatus
                    const label = status === 'custom' ? customStatus : null
                    // Every member but the viewer gets the menu — it is no
                    // longer only a moderation affordance, so its presence
                    // can't be keyed off kick/ban rights.
                    const canAct = !!roomId && m.user_id !== currentUserId

                    return (
                        <div
                            key={m.id}
                            className={`group flex items-center gap-2 px-3 py-1.5 mx-1 rounded
                                        hover:bg-fifth cursor-pointer ${dim ? 'opacity-40' : ''}`}
                        >
                            <Avatar user={m.user} size="sm" showStatus self={m.user_id === currentUserId} />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm text-text-secondary truncate leading-tight">
                                    {m.nickname ?? m.user.display_name}
                                </p>
                                {label && (
                                    <p className="text-[11px] text-text-muted truncate leading-tight">
                                        {label}
                                    </p>
                                )}
                            </div>
                            {canAct && (
                                <DropdownMenu
                                    trigger={
                                        <button
                                            className="opacity-0 group-hover:opacity-100 text-text-muted hover:text-text-primary transition-opacity duration-100 px-1"
                                            title="Member actions"
                                        >
                                            <MoreHorizontal className="w-4 h-4" />
                                        </button>
                                    }
                                    className="bg-third border border-sixth rounded-lg shadow-lg p-1 min-w-[140px]"
                                >
                                    {m.can_dm && m.user && (
                                        <DropdownMenu.Item onSelect={() => void startDirectMessage(m.user!)}>
                                            Send message
                                        </DropdownMenu.Item>
                                    )}
                                    {canManageMembers && (
                                        <DropdownMenu.Item onSelect={() => runAction('kick', m.user_id)}>
                                            Kick
                                        </DropdownMenu.Item>
                                    )}
                                    {canBanMembers && (
                                        <DropdownMenu.Item danger onSelect={() => runAction('ban', m.user_id)}>
                                            Ban
                                        </DropdownMenu.Item>
                                    )}
                                </DropdownMenu>
                            )}
                        </div>
                    )
                })}
            </div>
        )
    }

    return (
        <aside className="w-sidebar-members bg-second border-l-panel border-panel-border flex-shrink-0 overflow-y-auto py-4">
            {group(online, 'Online')}
            {group(offline, 'Offline', true)}

            {dmTarget && (
                <NewConversationModal initialSelected={[dmTarget]} onClose={() => setDmTarget(null)} />
            )}

            {pendingTransfer && (
                <OwnerTransferModal
                    message={pendingTransfer.message}
                    busy={busy}
                    onCancel={() => setPendingTransfer(null)}
                    onConfirm={() => runAction(pendingTransfer.action, pendingTransfer.userId, true)}
                />
            )}
        </aside>
    )
}
