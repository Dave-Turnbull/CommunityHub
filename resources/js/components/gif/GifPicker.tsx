import { Component, lazy, Suspense } from 'react'
import { Popover } from '@/components/ui/Popover'
import type { Attachment } from '@/types'
import type { ReactNode } from 'react'

// Lazy — same reasoning as EmojiPicker: no reason to ship the picker grid/
// infinite-scroll logic in the main bundle when most composer opens never
// touch it.
const Panel = lazy(() => import('@/components/gif/GifPickerPanel'))

interface BoundaryProps {
    onError?: () => void
    children: ReactNode
}

interface BoundaryState {
    failed: boolean
}

// Mirrors EmojiPicker's boundary — a failed dynamic import degrades to a
// small in-place fallback instead of crashing the channel view.
class GifPickerBoundary extends Component<BoundaryProps, BoundaryState> {
    state: BoundaryState = { failed: false }

    static getDerivedStateFromError() {
        return { failed: true }
    }

    componentDidCatch() {
        this.props.onError?.()
    }

    render() {
        if (this.state.failed) {
            return (
                <div className="w-[350px] h-[420px] bg-third grid place-items-center text-text-muted text-sm p-4 text-center">
                    Couldn't load the GIF picker.
                </div>
            )
        }

        return this.props.children
    }
}

interface Props {
    canSendImages?: boolean
    onPicked: (attachment: Attachment) => void
    /** A custom-list tile has no stored copy — clicking it inserts the raw URL into the composer text instead of attaching. */
    onInsertText?: (url: string) => void
    /** Called (in addition to the built-in fallback above) if the picker chunk fails to load, or a request inside it fails. */
    onError?: (message: string) => void
    children: ReactNode
}

export function GifPicker({ canSendImages, onPicked, onInsertText, onError, children }: Props) {
    return (
        <Popover
            trigger={children}
            side="top"
            align="end"
            sideOffset={8}
            className="rounded-lg overflow-hidden shadow-2xl border border-sixth"
        >
            <GifPickerBoundary onError={() => onError?.("Couldn't load the GIF picker.")}>
                <Suspense fallback={
                    <div className="w-[350px] h-[420px] bg-third grid place-items-center text-text-muted">
                        Loading…
                    </div>
                }>
                    <Panel canSendImages={canSendImages} onPicked={onPicked} onInsertText={onInsertText} onError={onError} />
                </Suspense>
            </GifPickerBoundary>
        </Popover>
    )
}
