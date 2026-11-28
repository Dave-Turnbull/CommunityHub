import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { fireEvent } from '@testing-library/dom'
import { COMMIT, useEdgeSwipe } from '@/hooks/useEdgeSwipe'

function touch(clientX: number, clientY: number, target: EventTarget = document.body) {
    return [{ clientX, clientY, identifier: 0, target }] as unknown as TouchList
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

describe('useEdgeSwipe', () => {
    it('opens the left drawer on a right-to-left swipe anywhere on screen', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [385, 100],
            [400 - COMMIT, 100],
        ])

        expect(cb.onOpenLeft).toHaveBeenCalledTimes(1)
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })

    it('opens the right drawer on a left-to-right swipe anywhere on screen', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [415, 100],
            [400 + COMMIT, 100],
        ])

        expect(cb.onOpenRight).toHaveBeenCalledTimes(1)
        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('abandons the gesture when vertical movement dominates the first 10px', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [402, 130],
            [400 - COMMIT, 160],
        ])

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })

    it('ignores a swipe starting inside a horizontally scrollable element', () => {
        const strip = document.createElement('div')
        strip.style.overflowX = 'auto'
        Object.defineProperty(strip, 'scrollWidth', { value: 500, configurable: true })
        Object.defineProperty(strip, 'clientWidth', { value: 300, configurable: true })
        document.body.appendChild(strip)

        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        fireEvent.touchStart(strip, { touches: touch(400, 100, strip) })
        fireEvent.touchMove(strip, { touches: touch(400 - COMMIT, 100, strip) })

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
        document.body.removeChild(strip)
    })

    it('closes the left drawer on a left-to-right swipe when open', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [415, 100],
            [400 + COMMIT, 100],
        ])

        expect(cb.onCloseLeft).toHaveBeenCalledTimes(1)
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })

    it('closes the right drawer on a right-to-left swipe when open', () => {
        const cb = baseCallbacks()
        cb.rightOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [385, 100],
            [400 - COMMIT, 100],
        ])

        expect(cb.onCloseRight).toHaveBeenCalledTimes(1)
        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('does nothing when horizontal travel never reaches the commit threshold', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [415, 100],
            [400 + COMMIT - 5, 100],
        ])

        expect(cb.onOpenRight).not.toHaveBeenCalled()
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
                { clientX: 400, clientY: 100, identifier: 0, target: document.body },
                { clientX: 450, clientY: 100, identifier: 1, target: document.body },
            ] as unknown as TouchList,
        })
        fireEvent.touchMove(document, { touches: touch(400 - COMMIT, 100) })

        expect(cb.onOpenLeft).not.toHaveBeenCalled()
    })

    it('fires only once per gesture even if movement continues', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [385, 100],
            [400 - COMMIT, 100],
            [400 - COMMIT - 40, 100],
        ])

        expect(cb.onOpenLeft).toHaveBeenCalledTimes(1)
    })

    it('prioritizes closing over opening when a drawer is open', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        cb.rightOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [415, 100],
            [400 + COMMIT, 100],
        ])

        expect(cb.onCloseLeft).toHaveBeenCalledTimes(1)
        expect(cb.onOpenRight).not.toHaveBeenCalled()
    })
})
