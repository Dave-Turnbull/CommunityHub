import { useEffect, useRef } from 'react'
import type { DrawerDragController } from '@/hooks/useDrawerDrag'

export const AXIS_LOCK = 10

interface UseEdgeSwipeOptions {
    enabled: boolean
    leftOpen: boolean
    rightOpen: boolean
    leftDrag: DrawerDragController
    rightDrag: DrawerDragController
}

type ActiveSide = 'left' | 'right' | null

type GestureState = {
    startX: number
    startY: number
    axisLocked: boolean
    abandoned: boolean
    active: ActiveSide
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

function resolveActiveSide(dx: number, leftOpen: boolean, rightOpen: boolean): ActiveSide {
    if (leftOpen || rightOpen) {
        if (dx > 0 && leftOpen) return 'left'
        if (dx < 0 && rightOpen) return 'right'
        return null
    }
    return resolveOpenTarget(dx)
}

function openingDelta(side: 'left' | 'right', dx: number): number {
    return side === 'left' ? -dx : dx
}

export function useEdgeSwipe({ enabled, leftOpen, rightOpen, leftDrag, rightDrag }: UseEdgeSwipeOptions) {
    const gesture = useRef<GestureState | null>(null)
    const latest = useRef({ leftOpen, rightOpen, leftDrag, rightDrag })
    latest.current = { leftOpen, rightOpen, leftDrag, rightDrag }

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
                active: null,
            }
        }

        const controllerFor = (side: 'left' | 'right') =>
            side === 'left' ? latest.current.leftDrag : latest.current.rightDrag

        const handleTouchMove = (e: TouchEvent) => {
            const state = gesture.current
            if (!state || state.abandoned) return
            if (e.touches.length !== 1) {
                if (state.active) controllerFor(state.active).endDrag(e.timeStamp)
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

                const { leftOpen: isLeftOpen, rightOpen: isRightOpen } = latest.current
                state.active = resolveActiveSide(dx, isLeftOpen, isRightOpen)
                if (state.active) controllerFor(state.active).beginDrag()
            }

            if (!state.active) return
            controllerFor(state.active).dragBy(openingDelta(state.active, dx), e.timeStamp)
        }

        const handleTouchEnd = (e: TouchEvent) => {
            const state = gesture.current
            if (state?.active) controllerFor(state.active).endDrag(e.timeStamp)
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
