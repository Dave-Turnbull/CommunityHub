import { useCallback, useSyncExternalStore } from 'react'

export const LEFT_SIDEBAR_INLINE_MIN = 1024
export const MEMBER_LIST_INLINE_MIN = 1024
export const MEMBER_LIST_DEFAULT_OPEN_MIN = 1280

export function useMediaQuery(query: string): boolean {
    const getSnapshot = useCallback(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return false
        return window.matchMedia(query).matches
    }, [query])

    const subscribe = useCallback(
        (onStoreChange: () => void) => {
            if (typeof window === 'undefined' || !window.matchMedia) return () => {}
            const mql = window.matchMedia(query)
            mql.addEventListener('change', onStoreChange)
            return () => mql.removeEventListener('change', onStoreChange)
        },
        [query],
    )

    return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

export function useLayoutBreakpoints() {
    const leftSidebarInline = useMediaQuery(`(min-width: ${LEFT_SIDEBAR_INLINE_MIN}px)`)
    const memberListInline = useMediaQuery(`(min-width: ${MEMBER_LIST_INLINE_MIN}px)`)
    const memberListDefaultOpen = useMediaQuery(`(min-width: ${MEMBER_LIST_DEFAULT_OPEN_MIN}px)`)

    return { leftSidebarInline, memberListInline, memberListDefaultOpen }
}
