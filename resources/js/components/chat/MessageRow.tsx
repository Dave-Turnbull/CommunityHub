import { useState } from 'react'
import { clsx } from 'clsx'
import { MessageSquare, Reply, SmilePlus } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { DropdownMenu } from '@/components/ui/DropdownMenu'
import { EmojiPicker } from '@/components/emoji/EmojiPicker'
import { CommentThread } from '@/components/chat/CommentThread'
import { MessageAttachments } from '@/components/chat/MessageAttachments'
import { ReplyPreviewContent } from '@/components/chat/ReplyPreviewContent'
import { removeMessage, saveEdit, toggleReaction } from '@/services/messageActions'
import type { CustomEmoji, Message, PaginatedMessages, User } from '@/types'
import { MessageContent } from '@/components/chat/MessageContent'
import { DeletedPlaceholder } from '@/components/chat/DeletedPlaceholder'

interface Props {
    message: Message
    scopeId: string
    grouped: boolean          // same author as previous → hide avatar/header
    currentUser: User
    onReply: (m: Message) => void
    /** "Go to message" (see CLAUDE.md) — jumps to the message a reply preview
     * points at. Only called from the reply-context button below. */
    onJumpToMessage?: (messageId: string) => void
    /** Briefly flashed after a jump lands on this row — see MessageList's scrollTo. */
    highlighted?: boolean
    /**
     * The `message_and_comment` channel type's inline "comment" popout —
     * see docs/comments-and-voting.md. Omitted/false for every other type.
     */
    commentsEnabled?: boolean
    maxCommentDepth?: number | null
    broadcastScope?: { id: string; type: 'channel' | 'conversation' }
    /** username → display name, threaded down to MessageContent for @mention chips. */
    memberNames?: Record<string, string>
    /** The viewer's own username — see MessageContent. */
    selfUsername?: string
    /** name → image_url, threaded to MessageContent for `:name:` rendering and used to render custom-emoji reaction pills. */
    customEmojiMap?: Map<string, string>
    /** The room's raw custom emoji list — threaded to EmojiPicker's reaction trigger. */
    customEmojis?: CustomEmoji[]
    /** Forwarded to MessageContent — see its doc on `showLinkPreviews`. */
    showLinkPreviews?: boolean
    /**
     * Whether the viewer holds ManageMessages in this channel's room — see
     * Channel.can_manage_messages. Offers Delete on another member's
     * message too; Edit stays author-only regardless. The server
     * (TextMessageService::destroyMessage) re-checks this plus
     * Role.effectiveModerationRank against the specific author — this only
     * drives whether the affordance appears.
     */
    canManageMessages?: boolean
}

const CUSTOM_EMOJI_RE = /^:([a-z0-9_]{1,32}):$/

const time = (iso: string) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

const fullTime = (iso: string) =>
    new Date(iso).toLocaleString([], {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    })

export function MessageRow({
    message, scopeId, grouped, currentUser, onReply, onJumpToMessage, highlighted,
    commentsEnabled, maxCommentDepth = null, broadcastScope, memberNames, selfUsername, showLinkPreviews,
    canManageMessages, customEmojiMap, customEmojis,
}: Props) {
    const [editing, setEditing] = useState(false)
    const [draft, setDraft] = useState(message.content ?? '')
    const [commentsOpen, setCommentsOpen] = useState(false)
    const [commentsInitial, setCommentsInitial] = useState<PaginatedMessages | null>(null)
    const [commentsLoading, setCommentsLoading] = useState(false)

    const toggleComments = async () => {
        if (commentsOpen) {
            setCommentsOpen(false)
            return
        }

        if (!commentsInitial) {
            setCommentsLoading(true)
            try {
                const { fetchComments } = await import('@/services/api')
                setCommentsInitial(await fetchComments(message.id))
            } finally {
                setCommentsLoading(false)
            }
        }

        setCommentsOpen(true)
    }

    const isMine = message.author_id === currentUser.id
    const tombstoned = !!message.is_tombstoned

    const react = (emoji: string) => {
        toggleReaction(scopeId, message, emoji).catch(() => {})
    }

    // Closes on submit rather than on the server's answer — saveEdit puts the
    // old content back if the save fails, and the editor comes back with the
    // draft still in it so the attempt isn't lost.
    const save = () => {
        const trimmed = draft.trim()
        setEditing(false)

        if (!trimmed || trimmed === message.content) return

        saveEdit(scopeId, message, trimmed).catch(() => setEditing(true))
    }

    return (
        <div
            className={clsx(
                'px-4 hover:bg-fifth transition-colors duration-75 group',
                grouped ? 'py-0.5' : 'pt-4 pb-0.5',
                highlighted && 'bg-accent-primary/10',
            )}
        >
            <div className="flex gap-3">
                {/* Gutter: avatar, or hover-timestamp when grouped */}
                <div className="w-10 flex-shrink-0">
                    {grouped ? (
                        <span className="block text-[10px] text-text-muted opacity-0 group-hover:opacity-100 pt-1 text-center select-none">
                            {time(message.created_at)}
                        </span>
                    ) : (
                        <Avatar user={message.author!} size="md" />
                    )}
                </div>

                <div className="flex-1 min-w-0">
                    {!grouped && (
                        <div className="flex items-baseline gap-2">
                            <span className="font-semibold text-text-primary">
                                {message.author?.display_name}
                            </span>
                            <span className="text-[11px] text-text-muted">
                                {fullTime(message.created_at)}
                            </span>
                        </div>
                    )}

                    {/* Reply context — jumps to the replied-to message (see CLAUDE.md's "go to message") */}
                    {message.reply_to && (
                        <button
                            type="button"
                            onClick={() => onJumpToMessage?.(message.reply_to_id!)}
                            className="flex items-center gap-1.5 mb-1 pl-2 border-l-2 border-sixth text-xs text-text-muted
                                       hover:border-accent-primary hover:text-text-secondary transition-colors text-left min-w-0"
                        >
                            <span className="font-medium text-text-secondary flex-shrink-0">
                                {message.reply_to.author?.display_name}
                            </span>
                            <ReplyPreviewContent message={message.reply_to} />
                        </button>
                    )}

                    {tombstoned ? (
                        <div className="leading-relaxed">
                            <DeletedPlaceholder />
                        </div>
                    ) : editing ? (
                        <div>
                            <textarea
                                value={draft}
                                onChange={(e) => setDraft(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save() }
                                    if (e.key === 'Escape') setEditing(false)
                                }}
                                autoFocus
                                className="w-full bg-third rounded p-2 text-sm resize-none focus:outline-none"
                                rows={2}
                            />
                            <p className="text-[11px] text-text-muted mt-1">
                                escape to cancel · enter to save
                            </p>
                        </div>
                    ) : (
                        <div className="text-text-primary leading-relaxed break-words whitespace-pre-wrap">
                            <MessageContent content={message.content ?? ''} memberNames={memberNames} selfUsername={selfUsername} showLinkPreviews={showLinkPreviews} customEmojis={customEmojiMap} />
                            {message.is_edited && (
                                <span className="text-[10px] text-text-muted ml-1">(edited)</span>
                            )}
                        </div>
                    )}

                    {!tombstoned && !!message.attachments?.length && (
                        <MessageAttachments attachments={message.attachments} />
                    )}

                    {/* Reactions */}
                    {!tombstoned && !!message.reactions?.length && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                            {message.reactions.map((r) => {
                                const customName = r.emoji.match(CUSTOM_EMOJI_RE)?.[1]
                                const customUrl = customName ? customEmojiMap?.get(customName) : undefined
                                return (
                                    <button
                                        key={r.emoji}
                                        onClick={() => react(r.emoji)}
                                        className={clsx(
                                            'flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors',
                                            r.reacted
                                                ? 'bg-accent-primary/20 border-accent-primary text-text-primary'
                                                : 'bg-fifth border-sixth text-text-secondary hover:border-accent-primary',
                                        )}
                                    >
                                        {customUrl ? (
                                            <img src={customUrl} alt={r.emoji} title={r.emoji} className="inline-block w-5 h-5 align-text-bottom object-contain" />
                                        ) : (
                                            <span>{r.emoji}</span>
                                        )}
                                        <span>{r.count}</span>
                                    </button>
                                )
                            })}
                        </div>
                    )}

                    {commentsEnabled && (
                        <div className="mt-1.5">
                            <button
                                type="button"
                                onClick={toggleComments}
                                disabled={commentsLoading}
                                className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
                            >
                                <MessageSquare className="w-3.5 h-3.5" />
                                {commentsLoading
                                    ? 'Loading…'
                                    : message.comment_count
                                        ? `${message.comment_count} comment${message.comment_count === 1 ? '' : 's'}`
                                        : 'Comment'}
                            </button>

                            {commentsOpen && commentsInitial && broadcastScope && (
                                <div className="mt-2 max-w-lg bg-fifth rounded-lg p-3 border-panel border-panel-border">
                                    <CommentThread
                                        parentId={message.id}
                                        parentDepth={0}
                                        initial={commentsInitial}
                                        broadcastScope={broadcastScope}
                                        currentUserId={currentUser.id}
                                        canComment
                                        maxDepth={maxCommentDepth}
                                        parentTombstoned={tombstoned}
                                        memberNames={memberNames}
                                        selfUsername={selfUsername}
                                        customEmojiMap={customEmojiMap}
                                        customEmojis={customEmojis}
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Hover actions */}
                {!tombstoned && (
                    <div className="opacity-0 group-hover:opacity-100 flex items-start gap-0.5 transition-opacity">
                        <EmojiPicker onSelect={react} customEmojis={customEmojis}>
                            <button className="p-1 rounded hover:bg-sixth text-text-muted hover:text-text-primary">
                                <SmilePlus className="w-4 h-4" />
                            </button>
                        </EmojiPicker>

                        <button
                            onClick={() => onReply(message)}
                            className="p-1 rounded hover:bg-sixth text-text-muted hover:text-text-primary"
                            title="Reply"
                        >
                            <Reply className="w-4 h-4" />
                        </button>

                        {(isMine || canManageMessages) && (
                            <DropdownMenu
                                trigger={
                                    <button className="p-1 rounded hover:bg-sixth text-text-muted hover:text-text-primary">
                                        ⋯
                                    </button>
                                }
                                align="end"
                                sideOffset={4}
                                className="min-w-[160px] p-1 rounded-md bg-fourth border border-sixth shadow-xl text-sm"
                            >
                                {isMine && <DropdownMenu.Item onSelect={() => setEditing(true)}>Edit</DropdownMenu.Item>}
                                <DropdownMenu.Item
                                    onSelect={() => { removeMessage(scopeId, message).catch(() => {}) }}
                                    danger
                                >
                                    Delete
                                </DropdownMenu.Item>
                            </DropdownMenu>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}
