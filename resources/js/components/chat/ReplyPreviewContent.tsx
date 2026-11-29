import { Paperclip } from 'lucide-react'
import type { Message } from '@/types'

interface Props {
    message: Message
}

/**
 * The compact "what am I replying to" preview — shared by MessageRow's
 * reply-context (a sent reply) and MessageInput's "Replying to…" bar (while
 * composing one), so both surfaces stay in sync. An image attachment gets an
 * actual thumbnail, not just its filename — text alongside it if the message
 * also has content, a paperclip plus the filename for a non-image
 * attachment, nothing extra beyond the author name if there's neither.
 */
export function ReplyPreviewContent({ message }: Props) {
    const image = message.attachments?.find((a) => a.mime_type.startsWith('image/'))
    const fallbackFile = !image ? message.attachments?.[0] : undefined
    const text = message.content || fallbackFile?.filename

    return (
        <>
            {image && (
                <img
                    src={image.url}
                    alt={image.filename}
                    className="h-6 w-6 rounded object-cover flex-shrink-0"
                />
            )}
            {!message.content && fallbackFile && <Paperclip className="w-3 h-3 flex-shrink-0" />}
            {text && <span className="truncate">{text}</span>}
        </>
    )
}
