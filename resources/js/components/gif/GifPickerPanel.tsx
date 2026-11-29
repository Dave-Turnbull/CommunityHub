import { useEffect, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { fetchGifProviders, fetchTrendingGifs, searchGifs, sendGif } from '@/services/api'
import type { GifItem, GifProviderInfo } from '@/types'

interface Props {
    onPicked: (attachment: Awaited<ReturnType<typeof sendGif>>) => void
    onError?: (message: string) => void
}

// Default export so GifPicker.tsx can `lazy(() => import(...))` it — the
// default-export-per-lazy-chunk convention React.lazy requires.
export default function GifPickerPanel({ onPicked, onError }: Props) {
    const [providers, setProviders] = useState<GifProviderInfo[] | null>(null)
    const [active, setActive] = useState<string | null>(null)
    const [query, setQuery] = useState('')
    const [items, setItems] = useState<GifItem[]>([])
    const [cursor, setCursor] = useState<string | null>(null)
    const [loading, setLoading] = useState(false)
    const [sending, setSending] = useState(false)
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const sentinelRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        fetchGifProviders()
            .then((list) => {
                const available = list.filter((p) => p.available)
                setProviders(available)
                setActive(available[0]?.key ?? null)
            })
            .catch(() => onError?.("Couldn't load GIF providers."))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const load = async (q: string, nextCursor: string | null, replace: boolean) => {
        if (!active) return
        setLoading(true)
        try {
            const page = q.trim()
                ? await searchGifs(active, q.trim(), nextCursor)
                : await fetchTrendingGifs(active, nextCursor)
            setItems((prev) => (replace ? page.items : [...prev, ...page.items]))
            setCursor(page.next_cursor)
        } catch {
            onError?.("Couldn't load GIFs. Try again.")
        } finally {
            setLoading(false)
        }
    }

    // Re-fetch from scratch whenever the active provider or (debounced) query changes.
    useEffect(() => {
        if (!active) return
        setItems([])
        setCursor(null)
        if (debounceRef.current) clearTimeout(debounceRef.current)
        debounceRef.current = setTimeout(() => load(query, null, true), query ? 300 : 0)
        return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, query])

    useEffect(() => {
        const sentinel = sentinelRef.current
        if (!sentinel) return
        const observer = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting && cursor && !loading) {
                load(query, cursor, false)
            }
        })
        observer.observe(sentinel)
        return () => observer.disconnect()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cursor, loading, query])

    const pick = async (gif: GifItem) => {
        if (!active || sending || !gif.full_url) return
        setSending(true)
        try {
            const attachment = await sendGif(active, gif.full_url, gif.title)
            onPicked(attachment)
        } catch {
            onError?.("Couldn't attach that GIF. Try again.")
        } finally {
            setSending(false)
        }
    }

    const activeProvider = providers?.find((p) => p.key === active)

    return (
        <div className="w-[350px] h-[420px] bg-third flex flex-col">
            {providers && providers.length > 1 && (
                <div className="flex gap-1 px-2 pt-2 flex-shrink-0">
                    {providers.map((p) => (
                        <button
                            key={p.key}
                            type="button"
                            onClick={() => setActive(p.key)}
                            className={clsx(
                                'px-2.5 py-1 rounded text-xs font-medium',
                                active === p.key
                                    ? 'bg-fifth text-text-primary'
                                    : 'text-text-muted hover:text-text-primary',
                            )}
                        >
                            {p.display_name}
                        </button>
                    ))}
                </div>
            )}

            <div className="px-2 pt-2 flex-shrink-0">
                <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search GIFs…"
                    className="w-full bg-fifth rounded px-2.5 py-1.5 text-sm text-text-primary
                               placeholder:text-text-muted focus:outline-none"
                />
            </div>

            <div className="flex-1 overflow-y-auto px-2 py-2">
                {providers?.length === 0 && (
                    <div className="h-full grid place-items-center text-text-muted text-sm text-center px-4">
                        No GIF providers are available.
                    </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                    {items.map((gif) => (
                        <button
                            key={gif.id}
                            type="button"
                            disabled={sending}
                            onClick={() => pick(gif)}
                            className="block rounded overflow-hidden bg-fifth disabled:opacity-50"
                        >
                            {gif.preview_url && (
                                <img src={gif.preview_url} alt={gif.title} className="w-full h-24 object-cover" />
                            )}
                        </button>
                    ))}
                </div>

                {loading && (
                    <div className="py-3 text-center text-xs text-text-muted">Loading…</div>
                )}

                <div ref={sentinelRef} />
            </div>

            {/* ToS requirement — GIPHY's attribution text, Klipy's results render exactly as returned. */}
            {activeProvider?.key === 'giphy' && (
                <div className="px-2 py-1.5 flex-shrink-0 text-[10px] text-text-muted text-center">
                    Powered by GIPHY
                </div>
            )}
        </div>
    )
}
