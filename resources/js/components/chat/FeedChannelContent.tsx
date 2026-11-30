import { useEffect, useState } from 'react'
import { MessageSquare, Rss } from 'lucide-react'
import { clsx } from 'clsx'
import { Avatar } from '@/components/ui/Avatar'
import { MessageAttachments } from '@/components/chat/MessageAttachments'
import { MessageInput } from '@/components/chat/MessageInput'
import { CommentThread } from '@/components/chat/CommentThread'
import { VoteControl } from '@/components/messages/VoteControl'
import { fetchChannelMessages, fetchComments, fetchTopPosts } from '@/services/api'
import type { TopSortPeriod } from '@/services/api'
import type { Channel, CustomEmoji, Message, PaginatedMessages, User, VoteSummary } from '@/types'
import { MessageContent } from '@/components/chat/MessageContent'
import { DeletedPlaceholder } from '@/components/chat/DeletedPlaceholder'

interface Props {
    channel: Channel
    currentUser: User
    commentsEnabled?: boolean
    maxCommentDepth?: number | null
    memberNames?: Record<string, string>
    selfUsername?: string
    mentionables?: { username: string; displayName: string }[]
    customEmojiMap?: Map<string, string>
    customEmojis?: CustomEmoji[]
}

const PERIODS: { value: TopSortPeriod; label: string }[] = [
    { value: 'hour', label: 'Past hour' },
    { value: 'day', label: 'Past day' },
    { value: 'week', label: 'Past week' },
    { value: 'month', label: 'Past month' },
    { value: 'all', label: 'All time' },
]

const fullTime = (iso: string) =>
    new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/**
 * A `feed` channel's single-column post list — like `forum`, composes the
 * text and vote Features with no primitive of its own (see
 * docs/architecture-vision.md's "a forum is not a new primitive"), but posts
 * are body-only (no title, see MessageInput's showTitleField) and comments
 * expand inline under the card rather than in a separate detail view —
 * there's no PostDetail equivalent here. Sort defaults to 'new' (plain
 * chronological); 'top' switches to the score-ranked, timeframe-filtered
 * offset contract (see services/api.ts's fetchTopPosts).
 */
export function FeedChannelContent({
    channel, currentUser, commentsEnabled = true, maxCommentDepth = 1,
    memberNames, selfUsername, mentionables, customEmojiMap, customEmojis,
}: Props) {
    const [sort, setSort] = useState<'new' | 'top'>('new')
    const [period, setPeriod] = useState<TopSortPeriod>('day')
    const [posts, setPosts] = useState<Message[]>([])
    const [composing, setComposing] = useState(false)
    const [expanded, setExpanded] = useState<Record<string, boolean>>({})

    useEffect(() => {
        let cancelled = false
        const run = async () => {
            const result = sort === 'top'
                ? (await fetchTopPosts(channel.id, { period })).data
                : [...(await fetchChannelMessages(channel.id)).data].reverse()
            if (!cancelled) setPosts(result)
        }
        run()
        return () => { cancelled = true }
    }, [channel.id, sort, period])

    const onPostVoteChange = (postId: string, next: VoteSummary) => {
        setPosts((p) => p.map((post) => (post.id === postId ? { ...post, votes: next } : post)))
    }

    return (
        <div className="flex flex-col h-full overflow-y-auto">
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-panel-border">
                <div className="flex items-center gap-1 bg-second rounded-lg p-1">
                    <button
                        onClick={() => setSort('new')}
                        className={clsx(
                            'px-3 py-1 rounded-md text-sm transition-colors',
                            sort === 'new' ? 'bg-accent-primary text-inverse' : 'text-text-secondary hover:text-text-primary',
                        )}
                    >
                        New
                    </button>
                    <button
                        onClick={() => setSort('top')}
                        className={clsx(
                            'px-3 py-1 rounded-md text-sm transition-colors',
                            sort === 'top' ? 'bg-accent-primary text-inverse' : 'text-text-secondary hover:text-text-primary',
                        )}
                    >
                        Top
                    </button>
                    {sort === 'top' && (
                        <select
                            value={period}
                            onChange={(e) => setPeriod(e.target.value as TopSortPeriod)}
                            className="bg-transparent text-sm text-text-secondary rounded px-2 py-1 focus:outline-none"
                        >
                            {PERIODS.map((p) => (
                                <option key={p.value} value={p.value}>{p.label}</option>
                            ))}
                        </select>
                    )}
                </div>

                <button
                    onClick={() => setComposing((c) => !c)}
                    className="px-3 py-1.5 rounded-lg bg-accent-primary hover:bg-accent-secondary text-inverse text-sm font-medium"
                >
                    {composing ? 'Cancel' : '+ New post'}
                </button>
            </div>

            {composing && (
                <div className="px-6 pt-4">
                    <MessageInput
                        scopeId={channel.id}
                        scopeType="channel"
                        placeholder="What's happening?"
                        replyTo={null}
                        onClearReply={() => {}}
                        onSent={(post) => {
                            setPosts((p) => [post, ...p])
                            setComposing(false)
                        }}
                        mentionables={mentionables}
                        customEmojis={customEmojis}
                    />
                </div>
            )}

            <div className="flex flex-col gap-3 p-6">
                {posts.length === 0 && !composing && (
                    <div className="text-center py-16">
                        <Rss className="w-8 h-8 mx-auto mb-2 text-text-muted" />
                        <p className="text-text-primary font-semibold">No posts yet</p>
                        <p className="text-sm text-text-muted">Be the first to post here.</p>
                    </div>
                )}

                {posts.map((post) => (
                    <FeedPostCard
                        key={post.id}
                        channel={channel}
                        post={post}
                        currentUser={currentUser}
                        commentsEnabled={commentsEnabled}
                        maxCommentDepth={maxCommentDepth}
                        expanded={!!expanded[post.id]}
                        onToggleExpanded={() => setExpanded((e) => ({ ...e, [post.id]: !e[post.id] }))}
                        onVoteChange={(next) => onPostVoteChange(post.id, next)}
                        memberNames={memberNames}
                        selfUsername={selfUsername}
                        mentionables={mentionables}
                        customEmojiMap={customEmojiMap}
                        customEmojis={customEmojis}
                    />
                ))}
            </div>
        </div>
    )
}

function FeedPostCard({
    channel, post, currentUser, commentsEnabled, maxCommentDepth, expanded, onToggleExpanded, onVoteChange,
    memberNames, selfUsername, mentionables, customEmojiMap, customEmojis,
}: {
    channel: Channel
    post: Message
    currentUser: User
    commentsEnabled: boolean
    maxCommentDepth: number | null
    expanded: boolean
    onToggleExpanded: () => void
    onVoteChange: (next: VoteSummary) => void
    memberNames?: Record<string, string>
    selfUsername?: string
    mentionables?: { username: string; displayName: string }[]
    customEmojiMap?: Map<string, string>
    customEmojis?: CustomEmoji[]
}) {
    const [commentsInitial, setCommentsInitial] = useState<PaginatedMessages | null>(null)

    useEffect(() => {
        if (!expanded || !commentsEnabled || commentsInitial) return
        let cancelled = false
        fetchComments(post.id).then((page) => { if (!cancelled) setCommentsInitial(page) })
        return () => { cancelled = true }
    }, [expanded, commentsEnabled, commentsInitial, post.id])

    return (
        <div className="flex flex-col gap-3 p-4 rounded-lg bg-second border-panel border-panel-border">
            <div className="flex items-start gap-3">
                {!post.is_tombstoned && (
                    <div className="pt-0.5">
                        <VoteControl message={post} onChange={onVoteChange} />
                    </div>
                )}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                        <Avatar user={post.author!} size="sm" />
                        <span className="text-sm font-medium text-text-secondary">{post.author?.display_name}</span>
                        <span className="text-[11px] text-text-muted">{fullTime(post.created_at)}</span>
                    </div>
                    {post.is_tombstoned ? (
                        <p className="leading-relaxed"><DeletedPlaceholder /></p>
                    ) : (
                        <>
                            <div className="text-text-primary leading-relaxed whitespace-pre-wrap break-words">
                                <MessageContent
                                    content={post.content ?? ''}
                                    memberNames={memberNames}
                                    selfUsername={selfUsername}
                                    customEmojis={customEmojiMap}
                                />
                            </div>
                            {!!post.attachments?.length && <MessageAttachments attachments={post.attachments} />}
                        </>
                    )}

                    <button
                        type="button"
                        onClick={onToggleExpanded}
                        className="flex items-center gap-1.5 text-xs text-text-muted hover:text-text-secondary mt-2"
                    >
                        <MessageSquare className="w-3 h-3 flex-shrink-0" />
                        {post.comment_count ? `${post.comment_count} comment${post.comment_count === 1 ? '' : 's'}` : 'No comments yet'}
                    </button>
                </div>
            </div>

            {expanded && commentsEnabled && commentsInitial && (
                <div className="pl-4">
                    <CommentThread
                        parentId={post.id}
                        parentDepth={0}
                        initial={commentsInitial}
                        broadcastScope={{ id: channel.id, type: 'channel' }}
                        currentUserId={currentUser.id}
                        canComment
                        maxDepth={maxCommentDepth}
                        parentTombstoned={post.is_tombstoned}
                        memberNames={memberNames}
                        selfUsername={selfUsername}
                        mentionables={mentionables}
                        customEmojiMap={customEmojiMap}
                        customEmojis={customEmojis}
                    />
                </div>
            )}
        </div>
    )
}
