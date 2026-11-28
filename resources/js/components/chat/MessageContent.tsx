import { Fragment, useMemo, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { formatMessage, type InlineToken, type MessageToken } from '@/services/messageFormat'

interface MentionContext {
    memberNames?: Record<string, string>
    selfUsername?: string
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

export function MessageContent({
    content,
    memberNames,
    selfUsername,
}: {
    content: string
    /** username → display name, used to resolve `@username` mentions into chips. */
    memberNames?: Record<string, string>
    /** The viewer's own username — renders a stronger chip variant for self-mentions. */
    selfUsername?: string
}) {
    const tokens = useMemo(() => formatMessage(content), [content])
    const mentions: MentionContext = { memberNames, selfUsername }
    return <>{tokens.map((token, i) => renderBlock(token, i, mentions))}</>
}
