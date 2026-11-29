# GIF picker

[← All docs](README.md) · See also: [attachments.md](attachments.md) ·
[message-formatting.md](message-formatting.md) ·
[capabilities-and-channel-types.md](capabilities-and-channel-types.md) ·
[service-layer.md](service-layer.md)

A multi-provider GIF search/trending picker in the composer, plus an inline preview
for a bare message link that already points at a `.gif`/`.webp`/`.mp4`/`.webm` URL.

## Providers

`App\Support\Gifs\GifProvider` is the interface every provider implements:
`search()`/`trending()` return a `GifResultPage` (`{items, next_cursor}`, each item
normalized to `{id, title, preview_url, full_url, width, height}`), plus `key()`,
`displayName()`, `enabled()`, `allowedHosts()`, and `attribution()`.

- `GiphyProvider` — GIPHY's REST API
  (`api.giphy.com/v1/gifs/search|trending`), offset-paginated (`cursor` is the numeric
  offset as a string). `attribution()` returns "Powered by GIPHY" — GIPHY's terms
  require that line to render alongside its results.
- `KlipyProvider` — Klipy's REST API. **Klipy's docs were not reachable while writing
  this class**, so its request/response shape (path-segment API key, `page`-based
  paging, a nested `images`-style rendition object) is an informed assumption rather
  than a verified contract — correct it by editing only this one class, nothing else
  depends on its specifics. `attribution()` returns `null` — Klipy's ToS requires its
  results (including any sponsored ones) to render exactly as returned, never
  filtered or reordered, but imposes no required attribution line.

Each provider isolates every URL, query param, and response-shape detail inside
itself — nothing above the provider layer (`GifSearchService`, the controller, the
frontend) branches on which provider answered, or needs to change when a provider's
API shape is corrected.

`App\Support\Gifs\GifProviderRegistry` lists providers in `config('services.
gif_provider_priority')` order (Giphy first) and exposes `all()`/`enabled()`/`find()`.
A provider is "enabled" when its API key is configured — `config('services.giphy')`/
`config('services.klipy')` each have `{enabled, api_key}`, `enabled` defaulting to
"a key is set" (`GIPHY_ENABLED`/`KLIPY_ENABLED` env vars can still force it off). With
no keys configured (every dev environment today), the registry has zero enabled
providers and the picker's trigger button simply never renders — see "Frontend"
below.

## Availability, failover, and caching

`App\Services\GifSearchService` is the orchestration layer — providers stay dumb
about rate limits and caching so neither duplicates the other's bookkeeping.

- **Caching runs first.** `search()`/`trending()` check a Redis-backed (`Cache`) key —
  `gifs:{provider}:{search|trending}:{md5 of params}` — before touching availability
  or the provider at all. A cache hit never re-checks cooldown and never calls the
  provider, so a provider already cooling down can still serve already-cached pages.
  Search entries live 15 minutes, trending entries 1 hour.
- **A 429 flags the provider unavailable for an hour.** Provider implementations throw
  `GifRateLimitedException` when the upstream API answers 429; `GifSearchService`
  catches it, writes a `gifs:cooldown:{provider}` cache flag (TTL 1 hour), and
  re-throws as `ProviderUnavailableException`, which `GifController` turns into a 503.
  While the flag is set, `resolveAvailable()` rejects before ever calling the provider
  again — the whole point of the cooldown.
- `GET /api/gifs/providers` (`listProviders()`) returns every *enabled* provider with
  an `available` flag (`false` while cooling down) — the frontend tab switcher only
  ever offers available providers, and hides itself entirely when there's only one.

## Endpoints

All under the authenticated `/api/*` group (`routes/api.php`), thin translators
(`Api\GifController`) over `GifSearchService` — see `docs/service-layer.md`'s
"Controllers are thin HTTP-to-Service translators" convention.

- `GET /api/gifs/providers` — the availability list above.
- `GET /api/gifs/{provider}/search?q=&cursor=` — one page (24 items), rate-limited by
  the named `gifs` limiter (120/min/user, `config/rate_limits.php`'s
  `RATE_LIMIT_GIFS_PER_MINUTE`).
- `GET /api/gifs/{provider}/trending?cursor=` — same shape, no query.
- `POST /api/gifs/{provider}/send` — fetches the chosen GIF's bytes *server-side* and
  turns them into a normal `Attachment` (see "Sending a GIF" below). Rate-limited by
  `throttle:uploads`, the same limiter a normal file upload uses.

Every one of these 503s with a clear message (`ProviderUnavailableException`'s text)
when the named provider is unknown, disabled, or cooling down from a 429.

## Sending a GIF

`POST /api/gifs/{provider}/send` takes `{url, title?}` — the `full_url` of a result the
frontend already fetched via search/trending. Before this server ever issues an
outbound request for that URL, `GifSearchService::fetchForSend()` validates its host
against the *specific provider's* `allowedHosts()` (e.g. GIPHY's `media*.giphy.com`
hosts) — a tampered or arbitrary URL claiming to be from a given provider is rejected
with a 422 rather than making this server fetch it. The response body is also capped
at `config('uploads.max_size_kb')` (the same ceiling a normal upload enforces) —
oversize is a 422, not a silently-truncated attachment.

`App\Services\AttachmentUploadService` is the shared attachment-creation path: it
originally lived only in `UploadController`, extracted here so neither the ordinary
upload flow nor the GIF-send flow duplicates "store bytes on the private `local`
disk, read image dimensions, create the `Attachment` row." `storeUploadedFile()`
covers the former (an `UploadedFile`), `storeContents()` the latter (a raw byte
string + content-type, since a server-side fetch has no `UploadedFile`). The returned
`Attachment` JSON is handed back to the frontend exactly like `uploadFile()`'s —
the composer attaches it to its pending list and sends it through the normal
`attachment_ids` message-send path, so `TextMessageService::authorizeSend()`'s
per-attachment `text.send_images` check (see
`docs/capabilities-and-channel-types.md`) applies to a GIF attachment exactly as it
does to any other image.

## Frontend

`resources/js/components/gif/GifPicker.tsx` mirrors `EmojiPicker.tsx`'s pattern
exactly: a Radix `Popover` trigger wrapping a `lazy()`-loaded chunk
(`GifPickerPanel.tsx`, the actual search/grid/infinite-scroll UI) in an error
boundary, so a failed dynamic import degrades to a small in-place fallback instead of
crashing the channel view, and also calls the optional `onError` prop so
`MessageInput` can surface it in its own composer error stack.

`GifPickerPanel`:

- Fetches `/api/gifs/providers` on mount and defaults to the first available one.
  Renders a small tab row only when more than one provider is available — a single
  available provider (the common case, since only one key is usually configured)
  shows no switcher at all.
- A debounced (300 ms) search box; an empty query loads trending instead. Switching
  providers or the (debounced) query re-fetches from scratch.
- A two-column grid of `preview_url` thumbnails, paged via an `IntersectionObserver`
  sentinel at the bottom — the same infinite-scroll shape `MessageList`'s paging
  sentinels use conceptually, independently implemented here since this is a fixed-size
  popover grid, not the scroll-anchored message window.
- Clicking a result calls `POST /api/gifs/{provider}/send`, then hands the resulting
  `Attachment` to `onPicked`. Klipy's results render in the order the API returned
  them, unfiltered — see "Providers" above for why.
- Renders "Powered by GIPHY" under the grid only while GIPHY is the active provider.

`MessageInput`'s action row gets a `Clapperboard` icon button (lucide, matching the
file-attach `Plus` and emoji `Smile` buttons next to it) that opens `GifPicker`.
Picking a GIF appends its `Attachment` to a new `gifAttachments` composer-state list,
rendered as a thumbnail alongside pending file previews (removable the same way) —
**not** sent immediately — so the user can still add text or more attachments before
hitting Send, matching how a picked file already works. `send()` merges
`gifAttachments`' ids into the same `attachment_ids` array as uploaded files.

Both the file-attach button and the GIF-picker button are gated by a new
`canSendImages` prop on `MessageInput` (default `true`, so every existing caller is
unaffected) — threaded from `Channel.can_send_images`/`Conversation.can_send_images`
(computed server-side as `hasCapability('text.send_images')`, mirroring the existing
`can_post` attribute) through `TextChannelContent` → `MessageInput`. A channel/
conversation whose `ChannelType` never grants `text.send_images` (today, none of the
built-in types restrict it that way, but a future custom type could) shows neither
affordance.

## Link auto-preview

`MessageContent.tsx` already tokenizes bare `http(s)://` URLs into `link` tokens (see
`docs/message-formatting.md`). When a `link` token's URL path (ignoring any query
string or fragment) ends in `.gif`, `.webp`, `.mp4`, or `.webm`, `MessageContent`
additionally renders an inline media preview below the normal clickable link text —
an `<img>` for `.gif`/`.webp`, a muted, looping, autoplaying `<video>` for `.mp4`/
`.webm`, both capped at the same `max-w-sm max-h-80` box `MessageAttachments`' embeds
use, and both opening the URL in a new tab on click (same destination the plain link
already goes to). This runs for *every* `link` token in the message, including ones
nested inside bold/italic/strikethrough or inside a quote — not just a lone top-level
link.

The preview is controlled by `MessageContent`'s optional `showLinkPreviews` prop,
defaulting to `true` so every existing call site (DM bodies, comments, forum posts)
keeps previewing without a change. `TextChannelContent` forwards the same
`canSendImages` capability flag described above into `MessageList` → `MessageRow` →
`MessageContent` as `showLinkPreviews` — a scope that can't send images also doesn't
get an automatic image preview rendered into it from a plain link, since both are the
same "receiving images into this scope" concern.
