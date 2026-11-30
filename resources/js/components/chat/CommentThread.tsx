import { useState } from 'react'
import { Avatar } from '@/components/ui/Avatar'
import { MessageInput } from '@/components/chat/MessageInput'
import { VoteControl } from '@/components/messages/VoteControl'
import { useChat } from '@/hooks/useChat'
import { useMessages } from '@/stores'
import type { CustomEmoji, Message, PaginatedMessages, VoteSummary } from '@/types'
import { MessageContent } from '@/components/chat/MessageContent'
import { DeletedPlaceholder } from '@/components/chat/DeletedPlaceholder'

interface BroadcastScope {
    id: string
    type: 'channel' | 'conversation'
}

interface CommentThreadProps {
    /** The message whose children this renders — a post or another comment. */
    parentId: string
    /** This parent's own nesting depth (0 for a post) — determines whether
     *  *this* thread's composer may add one more level. See maxDepth. */
    parentDepth: number
    initial: PaginatedMessages
    broadcastScope: BroadcastScope
    currentUserId: string
    canComment: boolean
    /**
     * Deepest a comment may nest — null (the default everywhere except
     * `message_and_comment`) means unlimited. 1 means only top-level
     * comments on the root message are allowed; a reply to a comment would
     * land at depth 2 and is hidden entirely rather than shown disabled —
     * see docs/comments-and-voting.md.
     */
    maxDepth?: number | null
    /**
     * The parent is a `[deleted]` placeholder: its comments stay readable and
     * repliable, but nothing may be added directly under it, so this thread
     * shows no composer.
     */
    parentTombstoned?: boolean
    /** username → display name, threaded down to MessageContent for @mention chips. */
    memberNames?: Record<string, string>
    /** The viewer's own username — see MessageContent. */
    selfUsername?: string
    /** Candidates for the reply composer's @mention autocomplete — see MessageInput. */
    mentionables?: { username: string; displayName: string }[]
    /** name → image_url, threaded down to MessageContent for `:name:` rendering. */
    customEmojiMap?: Map<string, string>
    /** The room's raw custom emoji list — threaded to the reply composer's EmojiPicker. */
    customEmojis?: CustomEmoji[]
}

/**
 * One message's top-level comments, each collapsed by default behind a
 * reply-count affordance — expanding one lazily fetches and mounts another
 * CommentThread for *its* children. This recursive shape, not a
 * depth-specific component, is what delivers "comments can have comments"
 * while never fetching an unbounded subtree at once. See
 * docs/comments-and-voting.md.
 */
export function CommentThread({
    parentId, parentDepth, initial, broadcastScope, currentUserId, canComment, maxDepth = null, parentTombstoned = false,
    memberNames, selfUsername, mentionables, customEmojiMap, customEmojis,
}: CommentThreadProps) {
    const { messages, hasOlder, loadOlder, commitSent } = useChat({
        scopeId: parentId,
        scopeType: 'message',
        initial,
        broadcastScope,
    })

    const canReplyHere = canComment && !parentTombstoned && (maxDepth === null || parentDepth < maxDepth)

    return (
        <div className="flex flex-col gap-3 pl-4 border-l-2 border-panel-border">
            {hasOlder && (
                <button
                    type="button"
                    onClick={loadOlder}
                    className="text-xs text-text-secondary hover:text-text-primary self-start"
                >
                    Load earlier comments
                </button>
            )}

            {messages.map((comment) => (
                <CommentRow
                    key={comment.id}
                    comment={comment}
                    broadcastScope={broadcastScope}
                    currentUserId={currentUserId}
                    canComment={canComment}
                    maxDepth={maxDepth}
                    memberNames={memberNames}
                    selfUsername={selfUsername}
                    mentionables={mentionables}
                    customEmojiMap={customEmojiMap}
                    customEmojis={customEmojis}
                />
            ))}

            {canReplyHere && (
                <MessageInput
                    scopeId={parentId}
                    scopeType="message"
                    placeholder="Write a comment…"
                    replyTo={null}
                    onClearReply={() => {}}
                    onSent={commitSent}
                    mentionables={mentionables}
                    customEmojis={customEmojis}
                />
            )}
        </div>
    )
}

function CommentRow({
    comment,
    broadcastScope,
    currentUserId,
    canComment,
    maxDepth,
    memberNames,
    selfUsername,
    mentionables,
    customEmojiMap,
    customEmojis,
}: {
    comment: Message
    broadcastScope: BroadcastScope
    currentUserId: string
    canComment: boolean
    maxDepth: number | null
    memberNames?: Record<string, string>
    selfUsername?: string
    mentionables?: { username: string; displayName: string }[]
    customEmojiMap?: Map<string, string>
    customEmojis?: CustomEmoji[]
}) {
    const [expanded, setExpanded] = useState(false)
    const [childInitial, setChildInitial] = useState<PaginatedMessages | null>(null)
    const [loading, setLoading] = useState(false)
    const patchMessage = useMessages((s) => s.update)

    // A reply to this comment would land at comment.depth + 1 — if that
    // exceeds maxDepth, there is nothing to expand into and no way to add
    // one, so the affordance is hidden entirely rather than shown disabled.
    const canNestFurther = maxDepth === null || comment.depth! < maxDepth

    const onVoteChange = (next: VoteSummary) => {
        patchMessage(comment.parent_message_id!, { ...comment, votes: next })
    }

    const expand = async () => {
        if (expanded) {
            setExpanded(false)
            return
        }

        if (!childInitial) {
            setLoading(true)
            try {
                const { fetchComments } = await import('@/services/api')
                setChildInitial(await fetchComments(comment.id))
            } finally {
                setLoading(false)
            }
        }

        setExpanded(true)
    }

    return (
        <div className="flex flex-col gap-2">
            <div className="flex items-start gap-2">
                <Avatar user={comment.author!} size="sm" />
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-text-primary">
                            {comment.author?.display_name}
                        </span>
                        {!comment.is_tombstoned && <VoteControl message={comment} onChange={onVoteChange} />}
                    </div>
                    <div className="text-sm text-text-secondary leading-relaxed break-words whitespace-pre-wrap">
                        {comment.is_tombstoned
                            ? <DeletedPlaceholder />
                            : <MessageContent content={comment.content ?? ''} memberNames={memberNames} selfUsername={selfUsername} customEmojis={customEmojiMap} />}
                    </div>
                    {canNestFurther && !(comment.is_tombstoned && !comment.comment_count) && (
                        <button
                            type="button"
                            onClick={expand}
                            disabled={loading}
                            className="text-xs text-text-secondary hover:text-text-primary"
                        >
                            {loading ? 'Loading…' : expanded ? 'Hide replies' : (comment.comment_count ? `${comment.comment_count} ${comment.comment_count === 1 ? 'reply' : 'replies'}` : 'Reply')}
                        </button>
                    )}
                </div>
            </div>

            {expanded && childInitial && canNestFurther && (
                <CommentThread
                    parentId={comment.id}
                    parentDepth={comment.depth!}
                    initial={childInitial}
                    broadcastScope={broadcastScope}
                    currentUserId={currentUserId}
                    canComment={canComment}
                    maxDepth={maxDepth}
                    parentTombstoned={comment.is_tombstoned}
                    memberNames={memberNames}
                    selfUsername={selfUsername}
                    mentionables={mentionables}
                    customEmojiMap={customEmojiMap}
                    customEmojis={customEmojis}
                />
            )}
        </div>
    )
}
