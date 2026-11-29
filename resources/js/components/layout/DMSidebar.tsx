import { useState } from 'react'
import { Paperclip, PenLine, Users } from 'lucide-react'
import { clsx } from 'clsx'
import { Link } from '@inertiajs/react'
import { Avatar } from '@/components/ui/Avatar'
import { NewConversationModal } from '@/components/messages/NewConversationModal'
import { UserPanel } from './UserPanel'
import { useLayoutBreakpoints } from '@/hooks/useBreakpoint'
import { useUI, useUnread } from '@/stores'
import type { Conversation, RecentCustomStatus, User } from '@/types'

interface Props {
    conversations: Conversation[]
    currentUser: User
    recentCustomStatuses: RecentCustomStatus[]
    activeConversationId?: string
}

/** For a DM show the other person; for a group show the group name. */
function title(c: Conversation, meId: string): string {
    if (c.type === 'group') return c.name ?? 'Group Chat'

    const other = c.participants?.find((p) => p.user_id !== meId)
    return other?.user?.display_name ?? 'Unknown'
}

export function DMSidebar({ conversations, currentUser, recentCustomStatuses, activeConversationId }: Props) {
    const [composing, setComposing] = useState(false)
    const { leftSidebarInline } = useLayoutBreakpoints()
    const { setLeftSidebarOpen } = useUI()
    const conversationUnread = useUnread((s) => s.conversationUnread)

    // The modal renders above the drawer's z-index — leaving the drawer open
    // behind it is still wrong, since it's the main-pane surface this
    // affordance opens.
    const openComposing = () => {
        if (!leftSidebarInline) setLeftSidebarOpen(false)
        setComposing(true)
    }

    const dms    = conversations.filter((c) => c.type === 'dm')
    const groups = conversations.filter((c) => c.type === 'group')

    const renderList = (list: Conversation[], label: string) => {
        if (!list.length) return null

        return (
            <div className="mb-4">
                <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    {label}
                </p>

                {list.map((c) => {
                    const other = c.participants?.find((p) => p.user_id !== currentUser.id)
                    const unread = conversationUnread[c.id] ?? c.unread_count

                    return (
                        <Link
                            key={c.id}
                            href={`/conversations/${c.id}`}
                            className={clsx(
                                'flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors duration-100',
                                c.id === activeConversationId
                                    ? 'bg-sixth text-text-primary'
                                    : 'text-text-secondary hover:text-text-primary hover:bg-fifth',
                            )}
                        >
                            {c.type === 'dm' && other?.user ? (
                                <Avatar user={other.user} size="sm" showStatus />
                            ) : (
                                <span className="w-8 h-8 grid place-items-center rounded-full bg-sixth">
                                    <Users className="w-4 h-4" />
                                </span>
                            )}

                            <div className="flex-1 min-w-0">
                                <p className="truncate">{title(c, currentUser.id)}</p>
                                {c.last_message && (
                                    <p className="flex items-center gap-1 text-[11px] text-text-muted truncate">
                                        {c.last_message.content ?? (
                                            <>
                                                <Paperclip className="w-2.5 h-2.5 flex-shrink-0" />
                                                Attachment
                                            </>
                                        )}
                                    </p>
                                )}
                            </div>

                            {unread > 0 && c.id !== activeConversationId && (
                                <span
                                    aria-label={`${unread} unread`}
                                    className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-xxs font-bold bg-danger text-inverse leading-none"
                                >
                                    {unread > 99 ? '99+' : unread}
                                </span>
                            )}
                        </Link>
                    )
                })}
            </div>
        )
    }

    return (
        <div className="w-sidebar-channel bg-second border-r-panel border-panel-border flex flex-col flex-shrink-0">
            <div className="h-12 px-3 flex items-center justify-between border-b border-third flex-shrink-0">
                <span className="font-semibold text-text-primary">Messages</span>
                <button
                    onClick={openComposing}
                    title="New message"
                    className="text-text-muted hover:text-text-primary transition-colors duration-100 flex-shrink-0"
                >
                    <PenLine className="w-4 h-4" />
                </button>
            </div>

            {composing && <NewConversationModal onClose={() => setComposing(false)} />}

            <nav className="flex-1 min-h-0 overflow-y-auto p-2 select-none">
                {renderList(dms, 'Direct Messages')}
                {renderList(groups, 'Group Messages')}

                {!conversations.length && (
                    <p className="px-2 py-4 text-xs text-text-muted">
                        No conversations yet.
                    </p>
                )}
            </nav>

            <UserPanel user={currentUser} recentCustomStatuses={recentCustomStatuses} />
        </div>
    )
}
