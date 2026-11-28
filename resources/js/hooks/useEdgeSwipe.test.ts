import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { fireEvent } from '@testing-library/dom'
import { COMMIT, EDGE_ZONE, useEdgeSwipe } from '@/hooks/useEdgeSwipe'

function touch(clientX: number, clientY: number) {
    return [{ clientX, clientY, identifier: 0, target: document.body }] as unknown as TouchList
}

function swipe(points: Array<[number, number]>) {
    fireEvent.touchStart(document, { touches: touch(...points[0]) })
    for (const point of points.slice(1)) {
        fireEvent.touchMove(document, { touches: touch(...point) })
    }
}

function baseCallbacks() {
    return {
        leftOpen: false,
        rightOpen: false,
        onOpenLeft: vi.fn(),
        onOpenRight: vi.fn(),
        onCloseLeft: vi.fn(),
        onCloseRight: vi.fn(),
    }
}

Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1000 })

describe('useEdgeSwipe', () => {
    it('opens the left drawer from a rightward swipe starting at the left edge', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [EDGE_ZONE - 1, 100],
            [EDGE_ZONE - 1 + 15, 100],
            [EDGE_ZONE - 1 + COMMIT, 100],
        ])

        expect(cb.onOpenLeft).toHaveBeenCalledTimes(1)
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })

    it('opens the right drawer from a leftward swipe starting at the right edge', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        const edgeX = window.innerWidth - EDGE_ZONE + 1
        swipe([
            [edgeX, 100],
            [edgeX - 15, 100],
            [edgeX - COMMIT, 100],
        ])

        expect(cb.onOpenRight).toHaveBeenCalledTimes(1)
        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('does not open when the swipe starts outside the edge zone', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [200, 100],
            [215, 100],
            [200 + COMMIT, 100],
        ])

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })

    it('abandons the gesture when vertical movement dominates the first 10px', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [10, 100],
            [12, 130],
            [70, 160],
        ])

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('closes the left drawer on a leftward swipe from mid-screen when open', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [385, 100],
            [400 - COMMIT, 100],
        ])

        expect(cb.onCloseLeft).toHaveBeenCalledTimes(1)
    })

    it('closes the right drawer on a rightward swipe from mid-screen when open', () => {
        const cb = baseCallbacks()
        cb.rightOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [415, 100],
            [400 + COMMIT, 100],
        ])

        expect(cb.onCloseRight).toHaveBeenCalledTimes(1)
    })

    it('does nothing when horizontal travel never reaches the commit threshold', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [10, 100],
            [20, 100],
            [10 + COMMIT - 5, 100],
        ])

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('attaches no listeners when disabled', () => {
        const spy = vi.spyOn(document, 'addEventListener')
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: false, ...cb }))

        expect(spy).not.toHaveBeenCalledWith('touchstart', expect.anything(), expect.anything())
        spy.mockRestore()
    })

    it('ignores multi-touch starts', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        fireEvent.touchStart(document, {
            touches: [
                { clientX: 5, clientY: 100, identifier: 0, target: document.body },
                { clientX: 50, clientY: 100, identifier: 1, target: document.body },
            ] as unknown as TouchList,
        })
        fireEvent.touchMove(document, { touches: touch(5 + COMMIT, 100) })

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('prioritizes closing over opening when both drawers are open', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        cb.rightOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [10, 100],
            [-5, 100],
            [10 - COMMIT, 100],
        ])

        expect(cb.onCloseLeft).toHaveBeenCalledTimes(1)
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })
})
