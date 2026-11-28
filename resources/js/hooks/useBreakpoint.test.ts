import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
    LEFT_SIDEBAR_INLINE_MIN,
    MEMBER_LIST_DEFAULT_OPEN_MIN,
    useLayoutBreakpoints,
    useMediaQuery,
} from './useBreakpoint'

type Listener = (e: MediaQueryListEvent) => void

function installMatchMediaStub(initialWidth: number) {
    let width = initialWidth
    const listenersByQuery = new Map<string, Set<Listener>>()

    const parseMinWidth = (query: string): number => {
        const match = query.match(/min-width:\s*(\d+)px/)
        return match ? Number(match[1]) : 0
    }

    const matchMedia = (query: string) => {
        const mql = {
            get matches() {
                return width >= parseMinWidth(query)
            },
            media: query,
            addEventListener: (_type: 'change', listener: Listener) => {
                if (!listenersByQuery.has(query)) listenersByQuery.set(query, new Set())
                listenersByQuery.get(query)!.add(listener)
            },
            removeEventListener: (_type: 'change', listener: Listener) => {
                listenersByQuery.get(query)?.delete(listener)
            },
        }
        return mql as unknown as MediaQueryList
    }

    window.matchMedia = matchMedia as typeof window.matchMedia

    const setWidth = (next: number) => {
        width = next
        for (const [query, listeners] of listenersByQuery) {
            const event = { matches: width >= parseMinWidth(query) } as MediaQueryListEvent
            listeners.forEach((listener) => listener(event))
        }
    }

    const listenerCount = (query: string) => listenersByQuery.get(query)?.size ?? 0

    return { setWidth, listenerCount }
}

describe('useMediaQuery', () => {
    let originalMatchMedia: typeof window.matchMedia

    beforeEach(() => {
        originalMatchMedia = window.matchMedia
    })

    afterEach(() => {
        window.matchMedia = originalMatchMedia
    })

    it('reflects the initial match', () => {
        installMatchMediaStub(1200)
        const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'))

        expect(result.current).toBe(true)
    })

    it('reflects a non-match initially', () => {
        installMatchMediaStub(800)
        const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'))

        expect(result.current).toBe(false)
    })

    it('updates when the underlying media state changes', () => {
        const { setWidth } = installMatchMediaStub(800)
        const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'))

        expect(result.current).toBe(false)

        act(() => setWidth(1200))

        expect(result.current).toBe(true)
    })

    it('cleans up its listener on unmount', () => {
        const { listenerCount } = installMatchMediaStub(800)
        const { unmount } = renderHook(() => useMediaQuery('(min-width: 1024px)'))

        expect(listenerCount('(min-width: 1024px)')).toBe(1)

        unmount()

        expect(listenerCount('(min-width: 1024px)')).toBe(0)
    })

    it('returns false when matchMedia is unavailable', () => {
        // @ts-expect-error simulating an environment without matchMedia
        window.matchMedia = undefined

        const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'))

        expect(result.current).toBe(false)
    })
})

describe('useLayoutBreakpoints', () => {
    let originalMatchMedia: typeof window.matchMedia

    beforeEach(() => {
        originalMatchMedia = window.matchMedia
    })

    afterEach(() => {
        window.matchMedia = originalMatchMedia
    })

    it('is all-inline-no-default-open at a tablet width', () => {
        installMatchMediaStub(LEFT_SIDEBAR_INLINE_MIN)
        const { result } = renderHook(() => useLayoutBreakpoints())

        expect(result.current).toEqual({
            leftSidebarInline: true,
            memberListInline: true,
            memberListDefaultOpen: false,
        })
    })

    it('is fully inline and member-list-open at a wide desktop width', () => {
        installMatchMediaStub(MEMBER_LIST_DEFAULT_OPEN_MIN)
        const { result } = renderHook(() => useLayoutBreakpoints())

        expect(result.current).toEqual({
            leftSidebarInline: true,
            memberListInline: true,
            memberListDefaultOpen: true,
        })
    })

    it('is all-overlay on a narrow mobile width', () => {
        installMatchMediaStub(500)
        const { result } = renderHook(() => useLayoutBreakpoints())

        expect(result.current).toEqual({
            leftSidebarInline: false,
            memberListInline: false,
            memberListDefaultOpen: false,
        })
    })
})

