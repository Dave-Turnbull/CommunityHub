# Conventions: full rationale

[← All docs](README.md) · See also: [traps.md](traps.md) · [recipes.md](recipes.md) ·
[testing.md](testing.md)

`CLAUDE.md`'s `## Conventions` section states each cross-cutting rule in a line or two.
This file holds the same rules with their full reasoning and mechanics — read the
matching entry here before changing code a rule covers. Add a new convention to both:
the rule to `CLAUDE.md`, the explanation here.

- **Commenting is parameter-gated (`comments_enabled`), not capability-gated** —
  don't add a `text.*` capability for it. Whether a channel/conversation allows
  threaded comments is a per-instance setting (`channels.settings.comments_enabled`),
  not a `ChannelType`-level grant; a comment is a message, so it reuses
  `TextMessageService` almost unchanged. Who may author one is the separate,
  standalone `Permission::Comment` (RBAC), deliberately independent of whatever
  gates ordinary posting in the same channel — both are required, checked
  independently. See `docs/comments-and-voting.md`.
- **The display name ("CommunityHub") is one env var, not a hardcoded string** —
  `APP_NAME` (`config('app.name')`, default `CommunityHub`). Backend/Blade code reads
  `config('app.name')` directly. The React bundle can't call `config()`, so it's
  threaded through two paths: `HandleInertiaRequests::share()` adds `appName` to every
  page's shared props (`SharedProps.appName` in `types/index.ts`) for components inside
  the React tree; `app.blade.php` also emits a `<meta name="app-name" content="...">`
  tag that `app.tsx` reads directly, since the Inertia `title` callback runs outside the
  React tree. Never hardcode the app's display name in a new page/component/mailable.
- **Login accepts either email or username through one field**, not two. The form
  posts a single `login` string; `AuthController::login` disambiguates with
  `str_contains($login, '@')` — safe because the registration regex
  (`/^[a-z0-9_.]+$/`) forbids `@` in usernames. Validation errors key off `login`, not
  `email` — don't reintroduce a separate `email` request field on this route.
- **UUIDs everywhere.** Every model uses `HasUuids`; every migration uses
  `$table->uuid('id')->primary()` and `foreignUuid(...)`. Never introduce
  auto-increment ids or `id()` on a domain table.
- **Messages are scoped** by either `channel_id` OR `conversation_id` (never both) —
  see `docs/conversations-and-invites.md` for the full shape and every service/
  controller that enforces membership on message-adjacent endpoints.
- **Broadcasts use `->toOthers()`.** The sender adds their own message to the
  Zustand store from the HTTP response; the socket only informs everyone else.
  `useMessages.add` has a dup-guard on id anyway — keep it.
- **Echo listeners use a leading dot** (`.MessageSent`) to match `broadcastAs()`
  names without the `App\Events` namespace prefix.
- **Zustand message store is keyed by scopeId** so multiple channels/DMs coexist.
  Reducer-style: `setWindow / prependOlder / appendNewer / add / insert / update /
  remove / setReactions`.
- **Message history is cursor-paginated in both directions**, 50/page (`?before=`
  for older, `?after=` for newer, never both), and what the client holds is a
  *window* of at most 150 messages, not everything it has ever loaded — paging past
  that cap drops rows from the far end and records a cursor to re-fetch them with.
  A window whose `hasNewer` is true is detached from the live tail, which suppresses
  live appends (they'd render a gap as contiguous history) and shows the
  jump-to-present button. Already-fetched pages come from
  `services/messageCache.ts`'s per-scope contiguous run rather than the network.
  See `docs/messages-and-pagination.md` before touching `useChat`, `MessageList`'s
  scroll anchoring, or either half of the cursor contract.
- **"Go to message"** is the general mechanic for landing on one specific message —
  a third cursor mode, `?around=`, centers the window on a target instead of
  walking away from an edge. A reply preview click and a direct link
  (`GET /messages/{message}`, see `Web\MessageController`) both use it today;
  building search results or pinned-message jumping should reuse the same
  `around` cursor / `useChat.jumpToMessage` / `MessageList`'s `scrollTo` prop
  rather than growing a parallel path. See `docs/messages-and-pagination.md`'s
  "Jumping to a message".
- **A mutation a reader triggers is applied to the client first, then reconciled** —
  reactions, edits and deletes all go through `services/messageActions.ts`
  (optimistic write → await → replace with the server's payload, or restore the
  previous state and rethrow). Don't call `api.addReaction`/`editMessage`/
  `deleteMessage` straight from a component; that's what made these feel laggy
  before. See `docs/messages-and-pagination.md`.
- **Message attachments go to the private `local` disk, never `public`**, and are only
  ever served through the authorized `GET /attachments/{attachment}` route — never a
  direct storage URL. `UploadController` hardcodes the `local` disk regardless of
  `FILESYSTEM_DISK`/`config('filesystems.default')` (that env var — `public` dev /
  `r2` prod, see `config/filesystems.php` — governs the *default* disk other,
  unrelated code might use, not attachment storage specifically). See
  `docs/attachments.md` for storage, visibility (`AttachmentPolicy`/`MessagePolicy` —
  an attachment is exactly as accessible as the message it's on), and deletion.
- **Images are compressed client-side before upload**, in `services/imageCompression.ts`'s
  `compressImageFile()` — called from `services/api.ts`'s `uploadFile`, so every caller of
  the one reusable upload path gets it automatically rather than needing to remember to
  compress. Downscales to a 1920px max dimension and re-encodes (JPEG/WebP get a quality
  pass, PNG stays lossless to preserve transparency); GIF and SVG are skipped outright
  (canvas would flatten GIF animation to one frame and rasterize SVG), as are files
  already under 300 KB. Fails open at every step — no canvas/`createImageBitmap` support,
  a decode error, or a "compressed" result that isn't actually smaller all fall back to
  the original file untouched, so a browser quirk never blocks the upload. Video has no
  client-side compression yet — only images.
- **User/room/conversation avatars have their own upload path, separate from message
  attachments** — `AvatarUploadControl` (crop-to-square via `react-easy-crop`, export via
  `imageCompression.ts`'s `cropAndExportAvatar()`) → `POST /api/avatars` →
  `AvatarService`/`Avatar`. The plain `avatar_url`/`icon_url` text input stays alongside it
  as a fallback — the upload path only ever fills that same field with a served URL. See
  docs/avatars.md.
- **Write-heavy `/api/*` routes are rate-limited per user through named limiters**, not a
  global `throttle:api`. `AppServiceProvider::boot()` registers `messages` (send, comment,
  edit), `uploads`, `reactions` (reactions + votes), `invites` (room + server) and
  `conversations` (create + add participants), each keyed by user id (IP if guest) with
  its per-minute limit read lazily from `config/rate_limits.php`; a new write route opts in
  with `->middleware('throttle:<name>')` in `routes/api.php`. A throttled request is a
  standard 429 + `Retry-After`, which `describeApiError()` turns into the composer's
  "too fast" message. Don't throttle GETs (history paging bursts) or heartbeats.
- **The upload size limit is one config value, not three independent hardcoded ones.**
  `config/uploads.php`'s `max_size_kb` (`UPLOAD_MAX_SIZE_KB` env var, default 100 MB) is
  the actual, user-facing limit — `UploadController` validates against it, and it's
  threaded to the frontend as `maxUploadSizeBytes` on every Inertia page (see
  `HandleInertiaRequests::share()`/`SharedProps`), which is what `MessageInput` checks
  client-side before ever uploading a file. nginx's `client_max_body_size`
  (`docker/nginx/default.conf`) and php.ini's `upload_max_filesize`/`post_max_size`
  (`docker/app/php.ini`) are separate, hard-coded ceilings set comfortably above this
  value — they exist so an over-limit request gets rejected at the edge instead of
  reaching PHP, not to be the tunable number themselves. Raising `UPLOAD_MAX_SIZE_KB`
  without also raising those ceilings just moves the 413 to a lower, still-wrong
  threshold — this exact mismatch (nginx defaulting to 1 MB with no override) is what
  originally made video uploads 413 before ever reaching Laravel's own (then 8 MB)
  validation.
- **The composer (`MessageInput`) has its own error stack**, local `useState`, scoped to
  that one composer instance — not a global toast system. It renders above the reply
  bar/file previews/textarea, inside the channel, one closable card per error (closing
  one never affects the others — see the id-capture note in `pushError`, a real bug this
  shipped with once already: capture the id before calling `setErrors`, don't read the
  ref from inside the updater). Every step of sending a message pushes into the same
  stack on failure: a rejected `sendChannelMessage`/`sendConversationMessage`/`onSend`,
  a rejected per-file `uploadFile` (named after the failing file), an oversized file
  caught client-side at selection/drop time (before ever uploading), and an
  `EmojiPicker` chunk-load failure (via its `onError` prop). `services/errorMessages.ts`'s
  `describeApiError()` turns an axios error into the user-facing sentence; a failed
  per-file upload wraps its message in `ComposerFriendlyError` first so send()'s outer
  catch knows not to re-describe it and lose the filename context. The whole stack
  clears at the start of the next send attempt (not on unmount, not on scope switch —
  same as the draft text/file list, which also don't reset on a channel switch today).
- **Error messages shown to users come only from `App\Exceptions\UserFacingException`
  (→ 422) — never from a broader catch.** A Service rejecting an operation with a
  sentence the user should read throws `UserFacingException`; Api controllers catch
  exactly that type and return its message as a 422. Anything else bubbles to
  Laravel's handler (logged, generic 500), and the frontend only displays a 422's
  `message` — other failures get a hand-written fallback plus `console.error` of the
  raw error. Catching `\InvalidArgumentException`-or-wider to build a 422 message is
  how a Guzzle internals message once reached the GIF picker. See
  `docs/service-layer.md`'s "User-facing errors".
- **Every color, corner radius, border width, and typography value is a themed CSS
  variable, not a literal.** `tailwind.config.js` points its `colors`/`borderRadius`/
  `borderWidth`/`fontSize`/`fontWeight`/`fontFamily` theme keys at CSS custom
  properties defined in `resources/css/app.css` (scoped to `[data-theme="classic"]`,
  the one theme ever expressed as an actual CSS rule); ordinary utility classes
  (`bg-second`, `rounded-lg`, `text-text-muted`) resolve through them. The six
  background tones are top-level color keys named by prominence, largest-covered-
  area first — `primary` (main content pane) → `second` → `third` → `fourth` →
  `fifth` → `sixth` (borders/dividers) — not by component or elevation metaphor.
  The accent color is `accent-primary`/`accent-secondary`/`accent-tertiary` (a
  color *family*, not "DEFAULT/hover/muted" — `secondary` shows up as more than
  just a hover state, e.g. the room-rail's active-room background). Major chrome
  regions (`RoomRail`, `ChannelSidebar`/`DMSidebar`, `MemberList`, `UserPanel`,
  and the `MessageInput` compose box) also carry a `border-panel
  border-panel-border` pair (directional on the sidebar/rail/member-list edges,
  all sides on the standalone compose box), quarter-pixel-stepped and at 0
  width in every preset except `black` (where the background scale alone can't
  tell adjacent panels apart) — see docs/theming.md's "Panel border" section
  before assuming a 0-width border on one of those components is dead code;
  it's a real, theme-controlled affordance. Never hardcode a raw hex color or pixel
  radius/border value in a component — reach for an existing token, or add one
  to `app.css`/`tailwind.config.js` if it doesn't exist yet. On top of that
  static layer, Settings' Appearance panel
  (`AppearanceSettings`) lets a signed-in user pick a built-in preset (`classic`/
  `midnight`/`ocean`/`light`/`black`, defined as pure data in `resources/js/
  services/theme.ts` — no CSS block per preset) and tweak individual variables on
  top, persisted server-side (`ThemePreference`) and applied at runtime via
  `document.documentElement.style.setProperty()`, which is what actually shows the
  chosen theme on every page. See `docs/theming.md` for the full token reference
  (the background scale, text/accent/status colors, radius and border-width
  scale), how the preset/override system and its backend allow-list
  (`App\Support\Theme\ThemeTokens`) work, and how to add another preset or token.
  Utility classes are applied inline in JSX, not extracted into `@layer components`
  classes — `resources/css/app.css` only holds `@layer base` (plus the theme
  variable block). When the same class string repeats across a component, copy the
  literal utility string rather than introducing a shared CSS class; use
  `clsx(...)` for conditional variants.
- **UI icons are `lucide-react` components, never emoji.** Every affordance's glyph —
  buttons, sidebar rows, headers, empty states, channel-type icons — is a lucide icon
  rendered inline, sized with Tailwind (`className="w-4 h-4"`) and left to inherit its
  color from the surrounding text; never hardcode `fill`/`stroke`/a color class on one
  just to make it visible. Emoji survive in exactly two places: message/reaction
  *content* (what a user typed or reacted with) and the emoji picker's own grid. An
  icon-only button needs a `title` or `aria-label`, since the glyph carries no text node
  for a test or a screen reader to find. `ChannelTypeDescriptor.icon`
  (`services/channelTypes.tsx`) is a `LucideIcon` component, not a string — consumers
  render `<descriptor.icon className="…" />`.
- **`RoomRail` is a horizontal bar across the top of every authenticated page**
  (`h-room-rail`, 56px). Pages render it via the shared `AppShell` component
  (`flex flex-col h-screen` with a `flex flex-1 min-h-0` row underneath holding
  the channel/DM sidebar + main content), which also handles the responsive
  inline-vs-drawer behavior of the left sidebar and member list — see
  `docs/responsive-layout.md` before touching either.
