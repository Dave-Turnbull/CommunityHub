import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { fireEvent } from '@testing-library/dom'
import { AXIS_LOCK, useEdgeSwipe } from '@/hooks/useEdgeSwipe'
import type { DrawerDragController } from '@/hooks/useDrawerDrag'

function touch(clientX: number, clientY: number, target: EventTarget = document.body) {
    return [{ clientX, clientY, identifier: 0, target }] as unknown as TouchList
}

function swipe(points: Array<[number, number]>) {
    fireEvent.touchStart(document, { touches: touch(...points[0]) })
    for (const point of points.slice(1)) {
        fireEvent.touchMove(document, { touches: touch(...point) })
    }
}

function mockDrag(): DrawerDragController {
    return {
        panelRef: () => {},
        backdropRef: () => {},
        mounted: true,
        beginDrag: vi.fn(),
        dragBy: vi.fn(),
        endDrag: vi.fn(),
    }
}

function baseCallbacks() {
    return {
        leftOpen: false,
        rightOpen: false,
        leftDrag: mockDrag(),
        rightDrag: mockDrag(),
    }
}

describe('useEdgeSwipe', () => {
    it('drags the left drawer open on a right-to-left swipe anywhere on screen', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 - AXIS_LOCK - 1, 100],
            [370, 100],
        ])

        expect(cb.leftDrag.beginDrag).toHaveBeenCalledTimes(1)
        expect(cb.leftDrag.dragBy).toHaveBeenCalled()
        expect(cb.rightDrag.beginDrag).not.toHaveBeenCalled()
    })

    it('drags the right drawer open on a left-to-right swipe anywhere on screen', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 + AXIS_LOCK + 1, 100],
            [430, 100],
        ])

        expect(cb.rightDrag.beginDrag).toHaveBeenCalledTimes(1)
        expect(cb.leftDrag.beginDrag).not.toHaveBeenCalled()
    })

    it('passes a positive opening delta to the left drawer as it drags further left', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 - AXIS_LOCK - 1, 100],
            [340, 100],
        ])

        const calls = (cb.leftDrag.dragBy as ReturnType<typeof vi.fn>).mock.calls
        const lastCall = calls[calls.length - 1]
        expect(lastCall?.[0]).toBeGreaterThan(0)
    })

    it('abandons the gesture when vertical movement dominates the first 10px', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [402, 130],
            [370, 160],
        ])

        expect(cb.leftDrag.beginDrag).not.toHaveBeenCalled()
        expect(cb.rightDrag.beginDrag).not.toHaveBeenCalled()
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
        fireEvent.touchMove(strip, { touches: touch(340, 100, strip) })

        expect(cb.leftDrag.beginDrag).not.toHaveBeenCalled()
        document.body.removeChild(strip)
    })

    it('drags the left drawer closed on a left-to-right swipe when open', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 + AXIS_LOCK + 1, 100],
            [430, 100],
        ])

        expect(cb.leftDrag.beginDrag).toHaveBeenCalledTimes(1)
        expect(cb.rightDrag.beginDrag).not.toHaveBeenCalled()
    })

    it('drags the right drawer closed on a right-to-left swipe when open', () => {
        const cb = baseCallbacks()
        cb.rightOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 - AXIS_LOCK - 1, 100],
            [370, 100],
        ])

        expect(cb.rightDrag.beginDrag).toHaveBeenCalledTimes(1)
        expect(cb.leftDrag.beginDrag).not.toHaveBeenCalled()
    })

    it('calls endDrag on touchend', () => {
        const cb = baseCallbacks()
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 - AXIS_LOCK - 1, 100],
            [370, 100],
        ])
        fireEvent.touchEnd(document)

        expect(cb.leftDrag.endDrag).toHaveBeenCalledTimes(1)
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
        fireEvent.touchMove(document, { touches: touch(370, 100) })

        expect(cb.leftDrag.beginDrag).not.toHaveBeenCalled()
    })

    it('prioritizes closing over opening when a drawer is open', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        cb.rightOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 + AXIS_LOCK + 1, 100],
            [430, 100],
        ])

        expect(cb.leftDrag.beginDrag).toHaveBeenCalledTimes(1)
        expect(cb.rightDrag.beginDrag).not.toHaveBeenCalled()
    })

    it('does nothing when neither drawer open and direction does not match either open candidate', () => {
        const cb = baseCallbacks()
        cb.leftOpen = true
        renderHook(() => useEdgeSwipe({ enabled: true, ...cb }))

        swipe([
            [400, 100],
            [400 - AXIS_LOCK - 1, 100],
            [370, 100],
        ])

        expect(cb.leftDrag.beginDrag).not.toHaveBeenCalled()
        expect(cb.rightDrag.beginDrag).not.toHaveBeenCalled()
    })
})
