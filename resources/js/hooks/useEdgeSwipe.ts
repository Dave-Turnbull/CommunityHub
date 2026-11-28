import { useEffect, useRef } from 'react'

export const COMMIT = 60
export const AXIS_LOCK = 10

interface UseEdgeSwipeOptions {
    enabled: boolean
    leftOpen: boolean
    rightOpen: boolean
    onOpenLeft: () => void
    onOpenRight: () => void
    onCloseLeft: () => void
    onCloseRight: () => void
}

type GestureState = {
    startX: number
    startY: number
    axisLocked: boolean
    abandoned: boolean
    consumed: boolean
}

// Edge-anchored opening was tried first and doesn't work on real devices:
// iOS back/forward and Android gesture navigation own the outermost strip of
// the screen, so a touch starting there rarely reaches the page. Opening is
// therefore an anywhere-on-screen horizontal swipe instead, and content that
// legitimately scrolls on x is protected by hasHorizontalScrollAncestor.
function hasHorizontalScrollAncestor(start: EventTarget | null): boolean {
    let el = start instanceof Element ? start : null
    while (el && el !== document.body) {
        if (el.scrollWidth > el.clientWidth + 1) {
            const overflowX = getComputedStyle(el).overflowX
            if (overflowX === 'auto' || overflowX === 'scroll') return true
        }
        el = el.parentElement
    }
    return false
}

/**
 * Swipe-to-open + swipe-to-close for the left sidebar / right member-list
 * drawers. Direction mapping: swiping right-to-left opens the left sidebar,
 * left-to-right opens the member list; the mirror direction closes, and with
 * a drawer open closing always wins over opening the other one.
 */
function resolveOpenTarget(dx: number): 'left' | 'right' {
    return dx < 0 ? 'left' : 'right'
}

export function useEdgeSwipe({
    enabled,
    leftOpen,
    rightOpen,
    onOpenLeft,
    onOpenRight,
    onCloseLeft,
    onCloseRight,
}: UseEdgeSwipeOptions) {
    const gesture = useRef<GestureState | null>(null)
    const latest = useRef({ leftOpen, rightOpen, onOpenLeft, onOpenRight, onCloseLeft, onCloseRight })
    latest.current = { leftOpen, rightOpen, onOpenLeft, onOpenRight, onCloseLeft, onCloseRight }

    useEffect(() => {
        if (!enabled) return

        const handleTouchStart = (e: TouchEvent) => {
            if (e.touches.length !== 1 || hasHorizontalScrollAncestor(e.target)) {
                gesture.current = null
                return
            }
            const touch = e.touches[0]
            gesture.current = {
                startX: touch.clientX,
                startY: touch.clientY,
                axisLocked: false,
                abandoned: false,
                consumed: false,
            }
        }

        const handleTouchMove = (e: TouchEvent) => {
            const state = gesture.current
            if (!state || state.abandoned || state.consumed) return
            if (e.touches.length !== 1) {
                state.abandoned = true
                return
            }

            const touch = e.touches[0]
            const dx = touch.clientX - state.startX
            const dy = touch.clientY - state.startY

            if (!state.axisLocked) {
                if (Math.abs(dx) < AXIS_LOCK && Math.abs(dy) < AXIS_LOCK) return
                state.axisLocked = true
                if (Math.abs(dy) > Math.abs(dx)) {
                    state.abandoned = true
                    return
                }
            }

            if (Math.abs(dx) < COMMIT) return

            const { leftOpen: isLeftOpen, rightOpen: isRightOpen, onOpenLeft: openLeft, onOpenRight: openRight, onCloseLeft: closeLeft, onCloseRight: closeRight } = latest.current

            if (isLeftOpen || isRightOpen) {
                if (dx > 0 && isLeftOpen) {
                    closeLeft()
                    state.consumed = true
                } else if (dx < 0 && isRightOpen) {
                    closeRight()
                    state.consumed = true
                }
                return
            }

            if (resolveOpenTarget(dx) === 'left') {
                openLeft()
            } else {
                openRight()
            }
            state.consumed = true
        }

        const handleTouchEnd = () => {
            gesture.current = null
        }

        document.addEventListener('touchstart', handleTouchStart, { passive: true })
        document.addEventListener('touchmove', handleTouchMove, { passive: true })
        document.addEventListener('touchend', handleTouchEnd, { passive: true })
        document.addEventListener('touchcancel', handleTouchEnd, { passive: true })

        return () => {
            document.removeEventListener('touchstart', handleTouchStart)
            document.removeEventListener('touchmove', handleTouchMove)
            document.removeEventListener('touchend', handleTouchEnd)
            document.removeEventListener('touchcancel', handleTouchEnd)
        }
    }, [enabled])
}
