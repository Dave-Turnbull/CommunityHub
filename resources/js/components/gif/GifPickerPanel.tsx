import { useEffect, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { Star, Trash2 } from 'lucide-react'
import {
    addGifCustomUrl,
    addGifFavorite,
    fetchGifCustomUrls,
    fetchGifFavorites,
    fetchGifProviders,
    fetchTrendingGifs,
    removeGifCustomUrl,
    removeGifFavorite,
    searchGifs,
    sendGif,
    sendGifFavorite,
} from '@/services/api'
import type { GifCustomUrl, GifFavorite, GifItem, GifProviderInfo } from '@/types'

interface Props {
    onPicked: (attachment: Awaited<ReturnType<typeof sendGif>>) => void
    /** Called when a custom-list tile is clicked — there's no stored copy, so the raw URL is inserted as text instead of attached. */
    onInsertText?: (url: string) => void
    onError?: (message: string) => void
    /** When the scope can't send images, provider results and favorites
     *  (both of which attach an image the server would reject at send)
     *  are hidden and only the text-inserting Custom tab remains. */
    canSendImages?: boolean
}

type Tab = string | 'favorites' | 'custom'

// Only a 422's message is user-authored by the backend (UserFacingException
// → see docs/service-layer.md's "User-facing errors"); any other failure's
// detail is developer-aimed, so it goes to the console and the user sees
// the fallback sentence.
function errorMessage(error: unknown, fallback: string): string {
    const response = (error as { response?: { status?: number; data?: { message?: string } } })?.response
    if (response?.status === 422 && response.data?.message) {
        return response.data.message
    }
    console.error(error)
    return fallback
}

function isVideoUrl(url: string): boolean {
    const path = url.split(/[?#]/)[0].toLowerCase()
    return path.endsWith('.mp4') || path.endsWith('.webm')
}

// Default export so GifPicker.tsx can `lazy(() => import(...))` it — the
// default-export-per-lazy-chunk convention React.lazy requires.
export default function GifPickerPanel({ onPicked, onInsertText, onError, canSendImages = true }: Props) {
    const [providers, setProviders] = useState<GifProviderInfo[] | null>(null)
    const [tab, setTab] = useState<Tab | null>(null)
    const [query, setQuery] = useState('')
    const [items, setItems] = useState<GifItem[]>([])
    const [cursor, setCursor] = useState<string | null>(null)
    const [loading, setLoading] = useState(false)
    const [sending, setSending] = useState(false)
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const sentinelRef = useRef<HTMLDivElement>(null)

    const [favorites, setFavorites] = useState<GifFavorite[]>([])
    const [customUrls, setCustomUrls] = useState<GifCustomUrl[]>([])
    const [newCustomUrl, setNewCustomUrl] = useState('')
    const [brokenCustomIds, setBrokenCustomIds] = useState<Set<string>>(new Set())
    const [inlineError, setInlineError] = useState<string | null>(null)

    useEffect(() => {
        if (!canSendImages) {
            setProviders([])
            setTab('custom')
        } else {
            fetchGifProviders()
                .then((list) => {
                    const available = list.filter((p) => p.available)
                    setProviders(available)
                    setTab(available[0]?.key ?? 'favorites')
                })
                .catch(() => onError?.("Couldn't load GIF providers."))
            fetchGifFavorites().then(setFavorites).catch(() => {})
        }
        fetchGifCustomUrls().then(setCustomUrls).catch(() => {})
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const isProviderTab = tab !== null && tab !== 'favorites' && tab !== 'custom'

    const load = async (q: string, nextCursor: string | null, replace: boolean) => {
        if (!isProviderTab || !tab) return
        setLoading(true)
        try {
            const page = q.trim()
                ? await searchGifs(tab, q.trim(), nextCursor)
                : await fetchTrendingGifs(tab, nextCursor)
            setItems((prev) => (replace ? page.items : [...prev, ...page.items]))
            setCursor(page.next_cursor)
        } catch {
            onError?.("Couldn't load GIFs. Try again.")
        } finally {
            setLoading(false)
        }
    }

    // Re-fetch from scratch whenever the active provider tab or (debounced) query changes.
    useEffect(() => {
        if (!isProviderTab) return
        setItems([])
        setCursor(null)
        if (debounceRef.current) clearTimeout(debounceRef.current)
        debounceRef.current = setTimeout(() => load(query, null, true), query ? 300 : 0)
        return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, query])

    useEffect(() => {
        const sentinel = sentinelRef.current
        if (!sentinel || !isProviderTab) return
        const observer = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting && cursor && !loading) {
                load(query, cursor, false)
            }
        })
        observer.observe(sentinel)
        return () => observer.disconnect()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cursor, loading, query, tab])

    const pick = async (gif: GifItem) => {
        if (!isProviderTab || !tab || sending || !gif.full_url) return
        setSending(true)
        try {
            const attachment = await sendGif(tab, gif.full_url, gif.title)
            onPicked(attachment)
        } catch {
            onError?.("Couldn't attach that GIF. Try again.")
        } finally {
            setSending(false)
        }
    }

    const pickFavorite = async (favorite: GifFavorite) => {
        if (sending) return
        setSending(true)
        setInlineError(null)
        try {
            const attachment = await sendGifFavorite(favorite.id)
            onPicked(attachment)
        } catch (error) {
            setInlineError(errorMessage(error, "Couldn't attach that favorite. Try again."))
        } finally {
            setSending(false)
        }
    }

    const favoriteBySourceUrl = (url: string) => favorites.find((f) => f.source_url === url)

    const toggleFavorite = async (url: string, provider: string | null, title?: string | null) => {
        const existing = favoriteBySourceUrl(url)
        setInlineError(null)
        try {
            if (existing) {
                await removeGifFavorite(existing.id)
                setFavorites((prev) => prev.filter((f) => f.id !== existing.id))
            } else {
                const favorite = await addGifFavorite(url, provider, title)
                setFavorites((prev) => [favorite, ...prev])
            }
        } catch (error) {
            setInlineError(errorMessage(error, "Couldn't save that favorite."))
        }
    }

    const removeFavorite = async (favorite: GifFavorite) => {
        setInlineError(null)
        try {
            await removeGifFavorite(favorite.id)
            setFavorites((prev) => prev.filter((f) => f.id !== favorite.id))
        } catch (error) {
            setInlineError(errorMessage(error, "Couldn't remove that favorite."))
        }
    }

    const addCustomUrl = async () => {
        const url = newCustomUrl.trim()
        if (!url) return
        setInlineError(null)
        try {
            const entry = await addGifCustomUrl(url)
            setCustomUrls((prev) => [...prev, entry])
            setNewCustomUrl('')
        } catch (error) {
            setInlineError(errorMessage(error, "Couldn't save that URL."))
        }
    }

    const removeCustomUrl = async (entry: GifCustomUrl) => {
        setInlineError(null)
        try {
            await removeGifCustomUrl(entry.id)
            setCustomUrls((prev) => prev.filter((c) => c.id !== entry.id))
        } catch (error) {
            setInlineError(errorMessage(error, "Couldn't remove that URL."))
        }
    }

    const activeProvider = providers?.find((p) => p.key === tab)

    return (
        <div className="w-[350px] h-[420px] bg-third flex flex-col">
            <div className="flex gap-1 px-2 pt-2 flex-shrink-0 overflow-x-auto">
                {providers?.map((p) => (
                    <button
                        key={p.key}
                        type="button"
                        onClick={() => setTab(p.key)}
                        className={clsx(
                            'px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap',
                            tab === p.key ? 'bg-fifth text-text-primary' : 'text-text-muted hover:text-text-primary',
                        )}
                    >
                        {p.display_name}
                    </button>
                ))}
                {canSendImages && (
                    <button
                        type="button"
                        onClick={() => setTab('favorites')}
                        className={clsx(
                            'px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap',
                            tab === 'favorites' ? 'bg-fifth text-text-primary' : 'text-text-muted hover:text-text-primary',
                        )}
                    >
                        Favorites
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => setTab('custom')}
                    className={clsx(
                        'px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap',
                        tab === 'custom' ? 'bg-fifth text-text-primary' : 'text-text-muted hover:text-text-primary',
                    )}
                >
                    Custom
                </button>
            </div>

            {isProviderTab && (
                <div className="px-2 pt-2 flex-shrink-0">
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search GIFs…"
                        className="w-full bg-fifth rounded px-2.5 py-1.5 text-sm text-text-primary
                                   placeholder:text-text-muted focus:outline-none"
                    />
                </div>
            )}

            {tab === 'custom' && (
                <div className="px-2 pt-2 flex-shrink-0 flex gap-1.5">
                    <input
                        value={newCustomUrl}
                        onChange={(e) => setNewCustomUrl(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') addCustomUrl() }}
                        placeholder="Add a GIF URL…"
                        aria-label="Add a GIF URL"
                        className="flex-1 bg-fifth rounded px-2.5 py-1.5 text-sm text-text-primary
                                   placeholder:text-text-muted focus:outline-none"
                    />
                    <button
                        type="button"
                        onClick={addCustomUrl}
                        className="px-2.5 py-1.5 rounded bg-fifth text-xs font-medium text-text-primary hover:text-text-primary"
                    >
                        Add
                    </button>
                </div>
            )}

            <div className="flex-1 overflow-y-auto px-2 py-2">
                {isProviderTab && (
                    <div className="grid grid-cols-2 gap-1.5">
                        {items.map((gif) => {
                            const favorited = gif.full_url ? !!favoriteBySourceUrl(gif.full_url) : false
                            return (
                                <div key={gif.id} className="relative group">
                                    <button
                                        type="button"
                                        disabled={sending}
                                        onClick={() => pick(gif)}
                                        className="block w-full rounded overflow-hidden bg-fifth disabled:opacity-50"
                                    >
                                        {gif.preview_url && (
                                            <img src={gif.preview_url} alt={gif.title} className="w-full h-24 object-cover" />
                                        )}
                                    </button>
                                    {gif.full_url && (
                                        <button
                                            type="button"
                                            aria-label={favorited ? 'Remove favorite' : 'Add favorite'}
                                            onClick={() => toggleFavorite(gif.full_url as string, tab as string, gif.title)}
                                            className={clsx(
                                                'absolute top-1 right-1 p-1 rounded bg-primary/70 opacity-0 group-hover:opacity-100 transition-opacity',
                                                favorited && 'opacity-100',
                                            )}
                                        >
                                            <Star className={clsx('w-3.5 h-3.5', favorited ? 'fill-current text-accent-primary' : 'text-text-primary')} />
                                        </button>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                )}

                {tab === 'favorites' && (
                    favorites.length === 0 ? (
                        <div className="h-full grid place-items-center text-text-muted text-sm text-center px-4">
                            No saved favorites yet.
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-1.5">
                            {favorites.map((favorite) => (
                                <div key={favorite.id} className="relative group">
                                    <button
                                        type="button"
                                        disabled={sending}
                                        onClick={() => pickFavorite(favorite)}
                                        className="block w-full rounded overflow-hidden bg-fifth disabled:opacity-50"
                                    >
                                        {favorite.mime_type.startsWith('video/') ? (
                                            <video src={favorite.url} className="w-full h-24 object-cover" muted loop />
                                        ) : (
                                            <img src={favorite.url} alt={favorite.title ?? 'Favorite GIF'} className="w-full h-24 object-cover" />
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Remove favorite"
                                        onClick={() => removeFavorite(favorite)}
                                        className="absolute top-1 right-1 p-1 rounded bg-primary/70 opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                        <Star className="w-3.5 h-3.5 fill-current text-accent-primary" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )
                )}

                {tab === 'custom' && (
                    customUrls.length === 0 ? (
                        <div className="h-full grid place-items-center text-text-muted text-sm text-center px-4">
                            No custom GIF URLs yet.
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-1.5">
                            {customUrls.map((entry) => {
                                const favorited = !!favoriteBySourceUrl(entry.url)
                                const broken = brokenCustomIds.has(entry.id)
                                return (
                                    <div key={entry.id} className="relative group">
                                        <button
                                            type="button"
                                            onClick={() => onInsertText?.(entry.url)}
                                            className="block w-full rounded overflow-hidden bg-fifth h-24"
                                        >
                                            {broken ? (
                                                <div className="w-full h-24 grid place-items-center text-text-muted text-xs">
                                                    Unavailable
                                                </div>
                                            ) : isVideoUrl(entry.url) ? (
                                                <video
                                                    src={entry.url}
                                                    className="w-full h-24 object-cover"
                                                    muted
                                                    loop
                                                    onError={() => setBrokenCustomIds((prev) => new Set(prev).add(entry.id))}
                                                />
                                            ) : (
                                                <img
                                                    src={entry.url}
                                                    alt="Custom GIF"
                                                    className="w-full h-24 object-cover"
                                                    onError={() => setBrokenCustomIds((prev) => new Set(prev).add(entry.id))}
                                                />
                                            )}
                                        </button>
                                        <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                type="button"
                                                aria-label={favorited ? 'Remove favorite' : 'Add favorite'}
                                                onClick={() => toggleFavorite(entry.url, null)}
                                                className="p-1 rounded bg-primary/70"
                                            >
                                                <Star className={clsx('w-3.5 h-3.5', favorited ? 'fill-current text-accent-primary' : 'text-text-primary')} />
                                            </button>
                                            <button
                                                type="button"
                                                aria-label="Remove custom URL"
                                                onClick={() => removeCustomUrl(entry)}
                                                className="p-1 rounded bg-primary/70"
                                            >
                                                <Trash2 className="w-3.5 h-3.5 text-text-primary" />
                                            </button>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )
                )}

                {loading && (
                    <div className="py-3 text-center text-xs text-text-muted">Loading…</div>
                )}

                {isProviderTab && <div ref={sentinelRef} />}
            </div>

            {inlineError && (
                <div role="alert" className="px-2 py-1.5 flex-shrink-0 text-[10px] text-danger text-center">
                    {inlineError}
                </div>
            )}

            {/* ToS requirement — GIPHY's attribution text, Klipy's results render exactly as returned. */}
            {activeProvider?.key === 'giphy' && (
                <div className="px-2 py-1.5 flex-shrink-0 text-[10px] text-text-muted text-center">
                    Powered by GIPHY
                </div>
            )}
        </div>
    )
}
