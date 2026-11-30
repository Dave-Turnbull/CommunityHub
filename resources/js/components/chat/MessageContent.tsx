import { Fragment, useMemo, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { formatMessage, type InlineToken, type MessageToken } from '@/services/messageFormat'

// Matches a link whose path (ignoring query/hash) ends in one of these —
// the inline auto-preview extension set. Case-insensitive (CDNs commonly
// upper-case extensions).
const PREVIEWABLE_EXTENSION_RE = /\.(gif|webp|mp4|webm)(?:[?#].*)?$/i

function isPreviewableMediaUrl(href: string): boolean {
    try {
        return PREVIEWABLE_EXTENSION_RE.test(new URL(href).pathname)
    } catch {
        return PREVIEWABLE_EXTENSION_RE.test(href)
    }
}

function collectPreviewableLinks(tokens: MessageToken[]): string[] {
    const links: string[] = []
    const visitInline = (inline: InlineToken[]) => {
        for (const token of inline) {
            if (token.type === 'link' && isPreviewableMediaUrl(token.href)) {
                links.push(token.href)
            } else if (token.type === 'bold' || token.type === 'italic' || token.type === 'strike') {
                visitInline(token.children)
            }
        }
    }
    for (const token of tokens) {
        if (token.type === 'quote') visitInline(token.children)
        else if (token.type !== 'codeBlock') visitInline([token as InlineToken])
    }
    return links
}

interface MentionContext {
    memberNames?: Record<string, string>
    selfUsername?: string
    /** name → image_url, room-scoped — see docs/message-formatting.md's `:name:` token. */
    customEmojis?: Map<string, string>
}

function renderInline(tokens: InlineToken[], mentions: MentionContext): ReactNode {
    return tokens.map((token, i) => {
        switch (token.type) {
            case 'text':
                return <Fragment key={i}>{token.value}</Fragment>
            case 'link':
                return (
                    <a
                        key={i}
                        href={token.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-text-link hover:text-text-link-hover hover:underline break-all"
                    >
                        {token.href}
                    </a>
                )
            case 'code':
                return (
                    <code key={i} className="bg-third rounded px-1 font-mono">
                        {token.value}
                    </code>
                )
            case 'mention': {
                const displayName = mentions.memberNames?.[token.username]
                if (!displayName) return <Fragment key={i}>{token.raw}</Fragment>
                const isSelf = token.username === mentions.selfUsername
                return (
                    <span
                        key={i}
                        className={clsx(
                            'rounded px-1 font-medium',
                            isSelf ? 'bg-accent-secondary text-inverse' : 'bg-accent-tertiary text-accent-primary',
                        )}
                    >
                        @{displayName}
                    </span>
                )
            }
            case 'customEmoji': {
                const url = mentions.customEmojis?.get(token.name)
                if (!url) return <Fragment key={i}>{token.raw}</Fragment>
                return (
                    <img
                        key={i}
                        src={url}
                        alt={token.raw}
                        title={token.raw}
                        className="inline-block w-5 h-5 align-text-bottom object-contain"
                    />
                )
            }
            case 'bold':
                return <strong key={i} className="font-semibold">{renderInline(token.children, mentions)}</strong>
            case 'italic':
                return <em key={i}>{renderInline(token.children, mentions)}</em>
            case 'strike':
                return <del key={i}>{renderInline(token.children, mentions)}</del>
        }
    })
}

function renderBlock(token: MessageToken, key: number, mentions: MentionContext): ReactNode {
    switch (token.type) {
        case 'codeBlock':
            return (
                <pre key={key} className="bg-third rounded p-2 my-1 overflow-x-auto whitespace-pre font-mono">
                    <code>{token.value}</code>
                </pre>
            )
        case 'quote':
            return (
                <blockquote key={key} className="border-l-4 border-sixth pl-3 my-1 text-text-secondary">
                    {renderInline(token.children, mentions)}
                </blockquote>
            )
        default:
            return <Fragment key={key}>{renderInline([token], mentions)}</Fragment>
    }
}

function LinkPreview({ href }: { href: string }) {
    const isVideo = /\.(mp4|webm)(?:[?#].*)?$/i.test(href)

    return isVideo ? (
        <video
            src={href}
            muted
            loop
            autoPlay
            playsInline
            className="max-w-sm max-h-80 rounded mt-1 cursor-pointer"
            onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}
        />
    ) : (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events
        <img
            src={href}
            alt=""
            className="max-w-sm max-h-80 rounded mt-1 cursor-pointer object-contain"
            onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}
        />
    )
}

export function MessageContent({
    content,
    memberNames,
    selfUsername,
    customEmojis,
    showLinkPreviews = true,
}: {
    content: string
    /** username → display name, used to resolve `@username` mentions into chips. */
    memberNames?: Record<string, string>
    /** The viewer's own username — renders a stronger chip variant for self-mentions. */
    selfUsername?: string
    /**
     * name → image_url, room-scoped (see docs/message-formatting.md's
     * `:name:` token) — undefined on a page with no room scope (DMs), where
     * `:name:` always falls back to literal text.
     */
    customEmojis?: Map<string, string>
    /**
     * Whether a `link` token whose URL ends in .gif/.webp/.mp4/.webm also
     * renders an inline media preview below the link text — suppressed (link
     * only) when the scope lacks `text.send_images`. Defaults to true so
     * every existing call site (DMs, comments) keeps previewing unless it
     * explicitly knows the scope can't send images — see
     * Channel.can_send_images/Conversation.can_send_images.
     */
    showLinkPreviews?: boolean
}) {
    const tokens = useMemo(() => formatMessage(content), [content])
    const mentions: MentionContext = { memberNames, selfUsername, customEmojis }
    const previewLinks = useMemo(
        () => (showLinkPreviews ? collectPreviewableLinks(tokens) : []),
        [tokens, showLinkPreviews]
    )

    return (
        <>
            {tokens.map((token, i) => renderBlock(token, i, mentions))}
            {previewLinks.map((href) => <LinkPreview key={href} href={href} />)}
        </>
    )
}
