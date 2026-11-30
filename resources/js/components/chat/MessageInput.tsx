import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { clsx } from 'clsx'
import { Clapperboard, Plus, Smile, X } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import { useDropzone } from 'react-dropzone'
import { EmojiPicker } from '@/components/emoji/EmojiPicker'
import { GifPicker } from '@/components/gif/GifPicker'
import { ReplyPreviewContent } from '@/components/chat/ReplyPreviewContent'
import { describeApiError } from '@/services/errorMessages'
import { fetchGifCustomUrls, fetchGifFavorites, uploadFile, sendChannelMessage, sendComment, sendConversationMessage } from '@/services/api'
import { useMessages } from '@/stores'
import type { Attachment, CustomEmoji, Message, SharedProps } from '@/types'
import type { SendPayload } from '@/services/api'

interface Mentionable {
    username: string
    displayName: string
}

// The "@" must not be glued onto a preceding letter/digit (so "foo@bar"
// doesn't trigger), and the partial run matches the same charset usernames
// are made of — see docs/ or MessageContent's `@username` token grammar.
const MENTION_TRIGGER_RE = /(?<![a-zA-Z0-9])@([a-zA-Z0-9_.]{0,32})$/

function detectMention(value: string, caret: number): { start: number; query: string } | null {
    const match = value.slice(0, caret).match(MENTION_TRIGGER_RE)
    if (!match) return null
    return { start: caret - match[0].length, query: match[1] }
}

interface Props {
    scopeId?: string
    // 'message' sends a comment (scopeId is the parent message's id) — see
    // docs/comments-and-voting.md. Same composer, same error stack, same
    // attachment/emoji support as an ordinary channel/conversation message.
    scopeType?: 'channel' | 'conversation' | 'message'
    placeholder: string
    replyTo: Message | null
    onClearReply: () => void
    /** When set, overrides the normal scope-based send — see NewConversationModal. */
    onSend?: (payload: SendPayload) => Promise<void>
    /**
     * Where a sent message goes. Defaults to a plain store append; the text
     * Feature passes useChat's commitSent, which also handles sending while
     * the message window is detached from the live tail.
     */
    onSent?: (message: Message) => void
    /** Rendered in line with the compose box, at its left — the jump-to-present slot. */
    leading?: ReactNode
    /**
     * Shows a headline input above the compose box, included in the payload
     * as `title` — a forum post's title, see docs/comments-and-voting.md.
     * Not offered for comments/ordinary messages, which have no headline.
     */
    showTitleField?: boolean
    /** Called as the text changes to a non-empty value; never for a 'message' (comment/forum) scope. */
    onTyping?: () => void
    /** Candidates for @mention autocomplete. Omitted entirely disables the feature. */
    mentionables?: Mentionable[]
    /**
     * Whether this scope grants `text.send_images` — gates the file-attach
     * button and the GIF picker trigger. Defaults to true so every existing
     * caller keeps showing both unless it explicitly knows otherwise (see
     * Channel.can_send_images/Conversation.can_send_images).
     */
    canSendImages?: boolean
    /** The room's custom emojis, shown in a "Custom" section of the emoji picker — undefined outside a room scope (DMs). */
    customEmojis?: CustomEmoji[]
}

interface ComposerError {
    id: number
    message: string
}

// Marks a message already turned into a user-facing sentence (a per-file
// upload failure, named after the file) so the outer catch in send() doesn't
// re-run describeApiError against it and lose that context.
class ComposerFriendlyError extends Error {}

export function MessageInput({
    scopeId, scopeType, placeholder, replyTo, onClearReply, onSend, onSent, leading, showTitleField, onTyping,
    mentionables, canSendImages = true, customEmojis,
}: Props) {
    const [text, setText] = useState('')
    const [title, setTitle] = useState('')
    const [files, setFiles] = useState<File[]>([])
    // GIFs the user picked — already turned into Attachments server-side
    // (GifController::send), so they're sent as-is alongside `files`
    // (which still need uploadFile()) rather than re-uploaded.
    const [gifAttachments, setGifAttachments] = useState<Attachment[]>([])
    // Whether the GIF button should render even when canSendImages is false
    // — the Favorites/Custom tabs are still useful then (a custom-list
    // click inserts text, not an attachment), but only once the user
    // actually has something saved in either.
    const [hasGifLibrary, setHasGifLibrary] = useState(false)
    const [busy, setBusy] = useState(false)
    const [errors, setErrors] = useState<ComposerError[]>([])
    const areaRef = useRef<HTMLTextAreaElement>(null)
    const nextErrorId = useRef(0)
    const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
    const [mentionIndex, setMentionIndex] = useState(0)
    const pendingCaret = useRef<number | null>(null)

    const mentionMatches = useMemo(() => {
        if (!mention || !mentionables) return []
        const q = mention.query.toLowerCase()
        return mentionables
            .filter((m) => m.username.toLowerCase().includes(q) || m.displayName.toLowerCase().includes(q))
            .slice(0, 8)
    }, [mention, mentionables])

    const mentionOpen = mentionMatches.length > 0

    useEffect(() => {
        if (canSendImages) return
        Promise.all([fetchGifFavorites(), fetchGifCustomUrls()])
            .then(([favorites, customUrls]) => setHasGifLibrary(favorites.length > 0 || customUrls.length > 0))
            .catch(() => {})
    }, [canSendImages])

    useEffect(() => {
        if (pendingCaret.current != null && areaRef.current) {
            areaRef.current.focus()
            areaRef.current.setSelectionRange(pendingCaret.current, pendingCaret.current)
            pendingCaret.current = null
        }
    }, [text])

    const insertMention = (m: Mentionable) => {
        if (!mention) return
        const before = text.slice(0, mention.start)
        const after = text.slice(mention.start + 1 + mention.query.length)
        const insertion = `@${m.username} `
        pendingCaret.current = before.length + insertion.length
        setText(before + insertion + after)
        setMention(null)
        setMentionIndex(0)
    }

    // The one server-configured upload ceiling (config/uploads.php) — see CLAUDE.md.
    // SharedProps lacks the index signature usePage's generic constraint wants, so
    // it's cast rather than passed as the type param (same shape Page<T>.props has
    // at runtime — it's always exactly what HandleInertiaRequests::share() sent).
    const { maxUploadSizeBytes } = usePage().props as unknown as SharedProps

    // The sender adds their own message locally — the broadcast uses toOthers()
    const addMessage = useMessages((s) => s.add)
    const commit = onSent ?? ((message: Message) => addMessage(scopeId!, message))

    // Errors here are scoped to this composer instance and cover the whole
    // send pipeline — message send, file upload, emoji picker load failure —
    // stacked and independently closable, cleared on the next send attempt.
    const pushError = (message: string) => {
        // Captured now, not read inside the updater — the updater runs later,
        // by which point a second pushError in the same tick would already
        // have bumped the ref, handing both errors the same id.
        const id = ++nextErrorId.current
        setErrors((prev) => [...prev, { id, message }])
    }
    const dismissError = (id: number) => setErrors((prev) => prev.filter((e) => e.id !== id))

    const addFiles = (candidates: File[]) => {
        const accepted: File[] = []
        for (const file of candidates) {
            if (file.size > maxUploadSizeBytes) {
                const maxMb = Math.round(maxUploadSizeBytes / (1024 * 1024))
                pushError(`${file.name} is too large to upload (max ${maxMb} MB).`)
            } else {
                accepted.push(file)
            }
        }
        if (accepted.length) setFiles((f) => [...f, ...accepted])
    }

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        noClick: true,
        noKeyboard: true,
        onDrop: addFiles,
    })

    const grow = () => {
        const el = areaRef.current
        if (!el) return
        el.style.height = 'auto'
        el.style.height = `${Math.min(el.scrollHeight, 200)}px`
    }

    const send = async () => {
        const content = text.trim()
        const hasTitle = showTitleField && title.trim().length > 0
        if ((!content && !files.length && !gifAttachments.length && !hasTitle) || busy) return

        setErrors([])
        setBusy(true)
        try {
            const uploaded = await Promise.all(files.map(async (file) => {
                try {
                    return await uploadFile(file)
                } catch (e) {
                    throw new ComposerFriendlyError(describeApiError(e, file.name))
                }
            }))

            const payload: SendPayload = {
                content: content || undefined,
                title: showTitleField ? (title.trim() || undefined) : undefined,
                attachment_ids: [...uploaded.map((a) => a.id), ...gifAttachments.map((a) => a.id)],
                reply_to_id: replyTo?.id,
            }

            if (onSend) {
                await onSend(payload)
            } else {
                const message = scopeType === 'channel' ? await sendChannelMessage(scopeId!, payload)
                    : scopeType === 'conversation' ? await sendConversationMessage(scopeId!, payload)
                    : await sendComment(scopeId!, payload)

                commit(message)
            }

            setText('')
            setTitle('')
            setFiles([])
            setGifAttachments([])
            setMention(null)
            onClearReply()
            if (areaRef.current) areaRef.current.style.height = 'auto'
        } catch (e) {
            pushError(e instanceof ComposerFriendlyError ? e.message : describeApiError(e, 'Your message'))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="px-4 pb-6 pt-1 flex-shrink-0 flex items-end gap-2">
            {leading}

            <div className="flex-1 min-w-0 relative">
                {mentionOpen && (
                    <div
                        role="listbox"
                        className="absolute bottom-full left-0 right-0 mb-1 bg-third border-panel border-panel-border
                                   rounded-lg shadow-lg max-h-56 overflow-y-auto z-20"
                    >
                        {mentionMatches.map((m, i) => (
                            <div
                                key={m.username}
                                role="option"
                                aria-selected={i === mentionIndex}
                                onMouseEnter={() => setMentionIndex(i)}
                                onClick={() => insertMention(m)}
                                className={clsx(
                                    'flex items-center gap-2 px-3 py-1.5 cursor-pointer',
                                    i === mentionIndex ? 'bg-fifth' : 'hover:bg-fifth',
                                )}
                            >
                                <span className="text-sm text-text-primary truncate">{m.displayName}</span>
                                <span className="text-xs text-text-muted truncate">@{m.username}</span>
                            </div>
                        ))}
                    </div>
                )}

                {!!errors.length && (
                    <div className="flex flex-col gap-1.5 mb-1.5">
                        {errors.map((e) => (
                            <div
                                key={e.id}
                                className="flex items-start gap-2 px-3 py-2 rounded-lg bg-danger/10 border
                                           border-danger/30 text-xs text-danger"
                            >
                                <span className="flex-1">{e.message}</span>
                                <button
                                    type="button"
                                    onClick={() => dismissError(e.id)}
                                    aria-label="Dismiss"
                                    className="flex-shrink-0 hover:text-text-primary"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {showTitleField && (
                    <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Title (optional)"
                        maxLength={300}
                        className="w-full bg-fifth rounded-t-lg border-panel border-panel-border border-b-0
                                   px-3 py-2 text-sm font-semibold text-text-primary placeholder:text-text-muted
                                   placeholder:font-normal focus:outline-none"
                    />
                )}

                {replyTo && (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-fifth rounded-t-lg
                                    border-b border-sixth text-xs text-text-muted min-w-0">
                        <span className="flex-shrink-0">
                            Replying to{' '}
                            <strong className="text-text-secondary">
                                {replyTo.author?.display_name}
                            </strong>
                        </span>
                        <ReplyPreviewContent message={replyTo} />
                        <button
                            onClick={onClearReply}
                            aria-label="Cancel reply"
                            className="ml-auto hover:text-text-primary flex-shrink-0"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}

                {(!!files.length || !!gifAttachments.length) && (
                    <div className="flex gap-2 flex-wrap px-3 py-2 bg-fifth border-b border-sixth">
                        {files.map((f, i) => (
                            <div key={i} className="relative group/file">
                                {f.type.startsWith('image/') ? (
                                    <img
                                        src={URL.createObjectURL(f)}
                                        alt={f.name}
                                        className="h-16 w-16 rounded object-cover"
                                    />
                                ) : (
                                    <div className="h-16 w-24 grid place-items-center bg-sixth rounded
                                                    text-[10px] text-text-muted p-1 text-center">
                                        {f.name}
                                    </div>
                                )}
                                <button
                                    onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                                    className="absolute -top-1 -right-1 w-4 h-4 grid place-items-center rounded-full
                                               bg-danger text-inverse opacity-0 group-hover/file:opacity-100"
                                    aria-label={`Remove ${f.name}`}
                                >
                                    <X className="w-2.5 h-2.5" />
                                </button>
                            </div>
                        ))}
                        {gifAttachments.map((a, i) => (
                            <div key={a.id} className="relative group/file">
                                <img src={a.url} alt={a.filename} className="h-16 w-16 rounded object-cover" />
                                <button
                                    onClick={() => setGifAttachments((prev) => prev.filter((_, j) => j !== i))}
                                    className="absolute -top-1 -right-1 w-4 h-4 grid place-items-center rounded-full
                                               bg-danger text-inverse opacity-0 group-hover/file:opacity-100"
                                    aria-label={`Remove ${a.filename}`}
                                >
                                    <X className="w-2.5 h-2.5" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <div
                    {...getRootProps()}
                    className={clsx(
                        'flex items-center bg-fifth rounded-lg border-panel border-panel-border',
                        (showTitleField || replyTo || files.length || gifAttachments.length) && 'rounded-t-none',
                        isDragActive && 'ring-2 ring-accent-primary',
                    )}
                >
                    <input {...getInputProps()} />

                    {canSendImages && (
                        <label aria-label="Attach a file" className="p-3 text-text-muted hover:text-text-primary cursor-pointer leading-none">
                            <Plus className="w-5 h-5" />
                            <input
                                type="file"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                    addFiles(Array.from(e.target.files ?? []))
                                    e.target.value = ''
                                }}
                            />
                        </label>
                    )}

                    <textarea
                        ref={areaRef}
                        rows={1}
                        value={text}
                        placeholder={isDragActive ? 'Drop files here' : placeholder}
                        disabled={busy}
                        onChange={(e) => {
                            setText(e.target.value)
                            grow()
                            if (e.target.value.trim() && scopeType !== 'message') onTyping?.()
                            if (mentionables) {
                                const caret = e.target.selectionStart ?? e.target.value.length
                                setMention(detectMention(e.target.value, caret))
                                setMentionIndex(0)
                            }
                        }}
                        onKeyDown={(e) => {
                            if (mentionOpen) {
                                if (e.key === 'ArrowDown') {
                                    e.preventDefault()
                                    setMentionIndex((i) => (i + 1) % mentionMatches.length)
                                    return
                                }
                                if (e.key === 'ArrowUp') {
                                    e.preventDefault()
                                    setMentionIndex((i) => (i - 1 + mentionMatches.length) % mentionMatches.length)
                                    return
                                }
                                if (e.key === 'Enter' || e.key === 'Tab') {
                                    e.preventDefault()
                                    insertMention(mentionMatches[mentionIndex])
                                    return
                                }
                                if (e.key === 'Escape') {
                                    e.preventDefault()
                                    setMention(null)
                                    return
                                }
                            }
                            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
                        }}
                        className="flex-1 bg-transparent py-3 text-sm text-text-primary
                                   placeholder:text-text-muted focus:outline-none resize-none leading-relaxed"
                    />

                    {(canSendImages || hasGifLibrary) && (
                        <GifPicker
                            canSendImages={canSendImages}
                            onPicked={(a) => setGifAttachments((prev) => [...prev, a])}
                            onInsertText={(url) => { setText((t) => (t ? `${t} ${url}` : url)); areaRef.current?.focus() }}
                            onError={(message) => pushError(message)}
                        >
                            <button aria-label="Add a GIF" className="p-3 text-text-muted hover:text-text-primary leading-none">
                                <Clapperboard className="w-5 h-5" />
                            </button>
                        </GifPicker>
                    )}

                    <EmojiPicker
                        onSelect={(e) => { setText((t) => t + e); areaRef.current?.focus() }}
                        onError={() => pushError("Couldn't load the emoji picker. Try again.")}
                        customEmojis={customEmojis}
                    >
                        <button aria-label="Insert an emoji" className="p-3 text-text-muted hover:text-text-primary leading-none">
                            <Smile className="w-5 h-5" />
                        </button>
                    </EmojiPicker>

                    {(text.trim() || files.length > 0 || gifAttachments.length > 0 || (showTitleField && title.trim())) && (
                        <button
                            onClick={send}
                            disabled={busy}
                            className="m-2 px-3 py-1.5 rounded bg-accent-primary hover:bg-accent-secondary text-inverse
                                       text-sm disabled:opacity-50"
                        >
                            {busy ? '…' : 'Send'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}
