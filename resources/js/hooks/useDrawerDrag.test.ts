import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
    FLICK_VELOCITY,
    MAX_SETTLE_DURATION,
    MIN_SETTLE_DURATION,
    resolveSettleTarget,
    settleDuration,
    useDrawerDrag,
    velocityFromSamples,
} from '@/hooks/useDrawerDrag'

describe('resolveSettleTarget', () => {
    it('commits open on a fast opening flick even from a mostly-closed position', () => {
        expect(resolveSettleTarget(0.1, FLICK_VELOCITY + 0.1)).toBe('open')
    })

    it('commits closed on a fast closing flick even from a mostly-open position', () => {
        expect(resolveSettleTarget(0.9, -(FLICK_VELOCITY + 0.1))).toBe('closed')
    })

    it('settles closed when released below the halfway point with no flick', () => {
        expect(resolveSettleTarget(0.3, 0)).toBe('closed')
    })

    it('settles open when released above the halfway point with no flick', () => {
        expect(resolveSettleTarget(0.7, 0)).toBe('open')
    })

    it('treats a slow drift below the flick threshold as a stop-and-release', () => {
        expect(resolveSettleTarget(0.4, FLICK_VELOCITY - 0.05)).toBe('closed')
    })
})

describe('settleDuration', () => {
    it('is shortest when there is almost no remaining distance to travel', () => {
        expect(settleDuration(0.98, 'open')).toBeLessThan(MIN_SETTLE_DURATION + 10)
        expect(settleDuration(0.02, 'closed')).toBeLessThan(MIN_SETTLE_DURATION + 10)
    })

    it('is longest when the full distance remains', () => {
        expect(settleDuration(0, 'open')).toBe(MAX_SETTLE_DURATION)
        expect(settleDuration(1, 'closed')).toBe(MAX_SETTLE_DURATION)
    })
})

describe('velocityFromSamples', () => {
    it('is zero with fewer than two samples', () => {
        expect(velocityFromSamples([{ t: 0, x: 0 }], 100)).toBe(0)
    })

    it('computes px/ms using only samples within the trailing window', () => {
        const samples = [
            { t: 0, x: 0 },
            { t: 50, x: 20 },
            { t: 150, x: 40 },
            { t: 200, x: 60 },
        ]
        const velocity = velocityFromSamples(samples, 200)
        expect(velocity).toBeCloseTo((60 - 40) / (200 - 150), 5)
    })

    it('is zero when every sample is older than the window (finger held still)', () => {
        const samples = [
            { t: 0, x: 0 },
            { t: 30, x: 120 },
            { t: 60, x: 240 },
        ]
        expect(velocityFromSamples(samples, 500)).toBe(0)
    })
})

describe('useDrawerDrag', () => {
    it('drags the panel following the finger without re-rendering per frame', () => {
        const rafCallbacks: Array<() => void> = []
        vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
            rafCallbacks.push(cb)
            return rafCallbacks.length
        })
        vi.stubGlobal('cancelAnimationFrame', () => {})

        const onOpenChange = vi.fn()
        const { result } = renderHook(() =>
            useDrawerDrag({ side: 'left', open: false, reducedMotion: false, onOpenChange }),
        )

        const panel = document.createElement('div')
        Object.defineProperty(panel, 'getBoundingClientRect', {
            value: () => ({ width: 300 }),
            configurable: true,
        })
        act(() => {
            result.current.panelRef(panel)
        })

        act(() => {
            result.current.beginDrag()
            result.current.dragBy(150, 0)
        })
        rafCallbacks.forEach((cb) => cb())

        expect(panel.style.transform).toBe('translateX(-50%)')

        act(() => {
            result.current.dragBy(180, 50)
            result.current.endDrag(100)
        })

        expect(onOpenChange).toHaveBeenCalledWith(true)
        vi.unstubAllGlobals()
    })

    it('commits closed when released below halfway with no flick', () => {
        vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
            cb()
            return 1
        })
        vi.stubGlobal('cancelAnimationFrame', () => {})

        const onOpenChange = vi.fn()
        const { result } = renderHook(() =>
            useDrawerDrag({ side: 'left', open: true, reducedMotion: false, onOpenChange }),
        )

        const panel = document.createElement('div')
        Object.defineProperty(panel, 'getBoundingClientRect', {
            value: () => ({ width: 300 }),
            configurable: true,
        })
        act(() => {
            result.current.panelRef(panel)
        })

        act(() => {
            result.current.beginDrag()
            result.current.dragBy(-200, 0)
            result.current.endDrag(10)
        })

        expect(onOpenChange).toHaveBeenCalledWith(false)
        vi.unstubAllGlobals()
    })
})
