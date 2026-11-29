import { useCallback, useEffect, useRef, useState } from 'react'

export const FLICK_VELOCITY = 0.3
export const OPEN_PROGRESS_THRESHOLD = 0.5
export const MIN_SETTLE_DURATION = 80
export const MAX_SETTLE_DURATION = 250
export const VELOCITY_WINDOW_MS = 100
export const OPEN_DURATION = 200

export type SettleTarget = 'open' | 'closed'

export function resolveSettleTarget(progress: number, velocity: number): SettleTarget {
    if (Math.abs(velocity) >= FLICK_VELOCITY) {
        return velocity > 0 ? 'open' : 'closed'
    }
    return progress > OPEN_PROGRESS_THRESHOLD ? 'open' : 'closed'
}

export function settleDuration(progress: number, target: SettleTarget): number {
    const remaining = target === 'open' ? 1 - progress : progress
    return Math.round(MIN_SETTLE_DURATION + remaining * (MAX_SETTLE_DURATION - MIN_SETTLE_DURATION))
}

type Sample = { t: number; x: number }

export function velocityFromSamples(samples: Sample[], now: number): number {
    if (samples.length < 2) return 0
    const windowStart = now - VELOCITY_WINDOW_MS
    const recent = samples.filter((s) => s.t >= windowStart)
    if (recent.length < 2) return 0
    const first = recent[0]
    const last = recent[recent.length - 1]
    const dt = last.t - first.t
    if (dt <= 0) return 0
    return (last.x - first.x) / dt
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value))
}

export interface DrawerDragController {
    panelRef: (node: HTMLDivElement | null) => void
    backdropRef: (node: HTMLDivElement | null) => void
    mounted: boolean
    beginDrag: () => void
    dragBy: (openingDelta: number, timestamp: number) => void
    endDrag: (timestamp: number) => void
}

interface UseDrawerDragOptions {
    side: 'left' | 'right'
    open: boolean
    reducedMotion: boolean
    onOpenChange: (open: boolean) => void
}

function panelTransform(side: 'left' | 'right', progress: number): string {
    const offset = (1 - progress) * 100
    return side === 'left' ? `translateX(-${offset}%)` : `translateX(${offset}%)`
}

export function useDrawerDrag({ side, open, reducedMotion, onOpenChange }: UseDrawerDragOptions): DrawerDragController {
    const panelNodeRef = useRef<HTMLDivElement | null>(null)
    const backdropNodeRef = useRef<HTMLDivElement | null>(null)
    const progressRef = useRef(open ? 1 : 0)
    const draggingRef = useRef(false)
    const dragStartProgressRef = useRef(0)
    const samplesRef = useRef<Sample[]>([])
    const unmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const rafRef = useRef<number | null>(null)
    const pendingProgressRef = useRef<number | null>(null)
    const [mounted, setMounted] = useState(open)
    const pendingOpenRef = useRef(false)
    const reducedMotionRef = useRef(reducedMotion)
    reducedMotionRef.current = reducedMotion

    const write = useCallback((progress: number, transitionMs: number | null) => {
        const panel = panelNodeRef.current
        const backdrop = backdropNodeRef.current
        if (panel) {
            panel.style.transition = transitionMs === null ? 'none' : `transform ${transitionMs}ms ease-out`
            panel.style.transform = panelTransform(side, progress)
        }
        if (backdrop) {
            backdrop.style.transition = transitionMs === null ? 'none' : `opacity ${transitionMs}ms ease-out`
            backdrop.style.opacity = String(progress * 0.6)
        }
    }, [side])

    useEffect(() => {
        if (draggingRef.current) return

        if (unmountTimerRef.current) {
            clearTimeout(unmountTimerRef.current)
            unmountTimerRef.current = null
        }

        if (open) {
            setMounted(true)
            if (panelNodeRef.current) {
                progressRef.current = 1
                write(1, reducedMotion ? 0 : OPEN_DURATION)
            } else {
                progressRef.current = 0
                pendingOpenRef.current = true
            }
        } else {
            const duration = reducedMotion ? 0 : OPEN_DURATION
            progressRef.current = 0
            write(0, duration)
            unmountTimerRef.current = setTimeout(() => {
                setMounted(false)
                unmountTimerRef.current = null
            }, duration)
        }
    }, [open, reducedMotion, write])

    useEffect(() => {
        return () => {
            if (unmountTimerRef.current) clearTimeout(unmountTimerRef.current)
            if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
        }
    }, [])

    const beginDrag = useCallback(() => {
        if (unmountTimerRef.current) {
            clearTimeout(unmountTimerRef.current)
            unmountTimerRef.current = null
        }
        draggingRef.current = true
        dragStartProgressRef.current = progressRef.current
        samplesRef.current = []
        setMounted(true)
        write(progressRef.current, null)
    }, [write])

    const flush = useCallback(() => {
        rafRef.current = null
        if (pendingProgressRef.current === null) return
        const progress = pendingProgressRef.current
        pendingProgressRef.current = null
        progressRef.current = progress
        write(progress, null)
    }, [write])

    const dragBy = useCallback((openingDelta: number, timestamp: number) => {
        if (!draggingRef.current) return
        const width = panelNodeRef.current?.getBoundingClientRect().width || 1
        const progress = clamp(dragStartProgressRef.current + openingDelta / width, 0, 1)
        samplesRef.current.push({ t: timestamp, x: openingDelta })
        pendingProgressRef.current = progress
        if (rafRef.current === null) {
            rafRef.current = requestAnimationFrame(flush)
        }
    }, [flush])

    const endDrag = useCallback((timestamp: number) => {
        if (!draggingRef.current) return
        draggingRef.current = false
        if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current)
            rafRef.current = null
        }
        if (pendingProgressRef.current !== null) {
            progressRef.current = pendingProgressRef.current
            pendingProgressRef.current = null
        }

        const velocity = velocityFromSamples(samplesRef.current, timestamp)
        const target = resolveSettleTarget(progressRef.current, velocity)
        const duration = reducedMotion ? 0 : settleDuration(progressRef.current, target)

        progressRef.current = target === 'open' ? 1 : 0
        write(progressRef.current, duration)

        if (target === 'closed') {
            unmountTimerRef.current = setTimeout(() => {
                setMounted(false)
                unmountTimerRef.current = null
            }, duration)
        }

        onOpenChange(target === 'open')
    }, [onOpenChange, reducedMotion, write])

    const panelRef = useCallback((node: HTMLDivElement | null) => {
        panelNodeRef.current = node
        if (!node) return
        write(progressRef.current, draggingRef.current ? null : 0)
        if (pendingOpenRef.current) {
            pendingOpenRef.current = false
            // Force a reflow so the browser commits the closed position before
            // the transition to open starts — otherwise the panel pops in.
            node.getBoundingClientRect()
            progressRef.current = 1
            write(1, reducedMotionRef.current ? 0 : OPEN_DURATION)
        }
    }, [write])

    const backdropRef = useCallback((node: HTMLDivElement | null) => {
        backdropNodeRef.current = node
        if (node) write(progressRef.current, draggingRef.current ? null : 0)
    }, [write])

    return { panelRef, backdropRef, mounted, beginDrag, dragBy, endDrag }
}
