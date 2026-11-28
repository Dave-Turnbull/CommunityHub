import { useEffect, useRef } from 'react'

export const EDGE_ZONE = 24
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
    fromLeftEdge: boolean
    fromRightEdge: boolean
}

/**
 * Edge-anchored swipe-to-open + swipe-to-close for the left sidebar / right
 * member-list drawers. Opening requires starting the touch within
 * `EDGE_ZONE` of the relevant screen edge — that's what keeps a horizontal
 * swipe inside content (code blocks, image strips, the notification filter
 * row) from being hijacked as a drawer gesture. Closing has no edge
 * requirement since the open drawer + backdrop already cover the screen.
 *
 * The open-direction mapping (left edge + rightward = open left, right edge
 * + leftward = open right) is centralized in `resolveOpenTarget` below so it
 * can be flipped in one place if it tests badly on-device.
 */
function resolveOpenTarget(fromLeftEdge: boolean, fromRightEdge: boolean, dx: number): 'left' | 'right' | null {
    if (fromLeftEdge && dx > 0) return 'left'
    if (fromRightEdge && dx < 0) return 'right'
    return null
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
            if (e.touches.length !== 1) {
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
                fromLeftEdge: touch.clientX <= EDGE_ZONE,
                fromRightEdge: touch.clientX >= window.innerWidth - EDGE_ZONE,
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
                if (dx < 0 && isLeftOpen) {
                    closeLeft()
                    state.consumed = true
                } else if (dx > 0 && isRightOpen) {
                    closeRight()
                    state.consumed = true
                }
                return
            }

            const target = resolveOpenTarget(state.fromLeftEdge, state.fromRightEdge, dx)
            if (target === 'left') {
                openLeft()
                state.consumed = true
            } else if (target === 'right') {
                openRight()
                state.consumed = true
            }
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
