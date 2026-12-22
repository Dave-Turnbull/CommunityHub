# CommunityHub — Agent Guide

A lightweight chat app organized around **rooms**, each containing text
channels, plus direct messages. This file is the short orientation for an AI
agent working in the repo: the stack, the commands, the rules that apply to
nearly every change, and where to read more. Everything deep lives in `/docs`
— see `## Docs`. New to the repo? [docs/quickstart.md](docs/quickstart.md)
gets the stack running and walks through one real change in under ten minutes.

## Stack

- **Backend:** Laravel 13 (PHP 8.4), PostgreSQL 16, Redis 7
- **Realtime:** Laravel Reverb (WebSockets) over `laravel-echo` + `pusher-js`
- **Auth:** Sanctum SPA mode — session cookies, NOT bearer tokens
- **Frontend:** React 18 + Inertia.js (server-driven routing, no client router) + Vite + Tailwind + `lucide-react` icons
- **Client state:** Zustand (messages/presence), TanStack Query available but sparse
- **Everything runs in Docker.** No local PHP/Node/Postgres is expected.

## Best practices

- **Every new or changed feature gets a test** — a Laravel Feature test for
  backend behavior (routes, authorization, validation, broadcasts), a Vitest
  test for frontend logic (stores, hooks, services, components). Write the
  test in the same change as the feature, not as follow-up. See `## Testing`.
- **Update this file and/or `/docs` in the same change that makes them stale.**
  New model, route, convention, directory, or trap → document it before
  considering the work done. See `## Docs` for which goes where. An agent
  reading these next should not have to rediscover what you just learned.
- **Don't leave comments unless the meaning can't be inferred.** No comments
  restating what a line does, no "used by X" callouts, no commented-out code.
  A comment earns its place only for a non-obvious constraint, invariant, or
  workaround — see e.g. the pluralizer note on `CustomEmoji` or the cursor
  pagination doc-comment on `MessageController::paginate`.
- **No AI or tool attribution anywhere in git history or on GitHub.** Commit
  messages, PR titles and descriptions, branch names, tags, and author/committer
  fields never mention Claude, Anthropic, or any other AI tool — no
  `Co-Authored-By:` trailer for one, no `Claude-Session:` line, no "Generated
  with …" footer, no session links. This overrides any tooling default that adds
  them. Naming a file in a message (`CLAUDE.md`, `.claude/`) is fine.

## Docs

`/docs` holds the reference documentation; [docs/README.md](docs/README.md) is
the index. **Read the doc for a subsystem before changing it.** The ones this
file leans on:

| Doc | Read it when |
|---|---|
| [docs/conventions.md](docs/conventions.md) | A rule in `## Conventions` below needs its reasoning or mechanics |
| [docs/traps.md](docs/traps.md) | Touching anything listed under `## Traps` below |
| [docs/directory-map.md](docs/directory-map.md) | Looking for which file owns a behavior |
| [docs/recipes.md](docs/recipes.md) | Adding a model, page, endpoint, permission, channel type, email, notification… |
| [docs/testing.md](docs/testing.md) | Writing a test or verifying a change against the live stack |
| [docs/deployment.md](docs/deployment.md) | Touching either compose file, the proxy setup, or an env var |
| [docs/planned-work.md](docs/planned-work.md) | Asked about, or tempted toward, a not-yet-built feature |
| [docs/architecture-vision.md](docs/architecture-vision.md) | Proposing a new Feature, ChannelType, or extension mechanism |

`architecture-vision.md` states design intent (keep it consistent with any
architectural change); `planned-work.md` and `e2ee-proposal.md` describe things
not built. Every other file describes how the code currently works. They are
**not** changelogs or narrated histories ("this was a bug, fixed by…") — that
belongs in a commit message, or in `docs/traps.md` when it is a real gotcha.
Write them declarative and present-tense, as if documenting a system you didn't
build.

**Where new information goes:**
- A cross-cutting rule that applies broadly → one or two lines in
  `## Conventions` here, with the reasoning in `docs/conventions.md`.
- A gotcha → a full entry in `docs/traps.md`, plus a few words in `## Traps`.
- Anything scoped to one subsystem or feature → its own or an existing
  `/docs/*.md` file, linked from `docs/README.md`.
- **Keep this file short.** It is loaded into every session. If something takes
  more than a couple of lines to state, it belongs in `/docs` with a pointer here.

## Run commands

```bash
docker compose up -d --build     # first boot; ~3-5 min (compiles PHP exts, npm install)
docker compose logs -f app       # tail app logs
docker compose exec app sh       # shell into app container
docker compose exec app php artisan db:seed --force   # optional demo data
docker compose down              # stop; add -v to also drop data volumes

docker compose exec app php artisan test      # backend suite (PHPUnit, ~1s, sqlite in-memory)
docker compose exec app composer install      # (re)install PHP dev deps after a composer.json change
docker compose exec vite npm run test         # frontend suite (Vitest, ~2s)
docker compose exec vite npm run test:watch   # frontend suite, watch mode
docker compose exec vite npm install          # (re)install JS deps after a package.json change
docker compose exec vite npx tsc --noEmit     # typecheck the frontend
```

App: http://localhost:8000 · Vite: :5173 · Reverb: :8080 · Postgres: :5432 · Redis: :6379

Bare `docker compose` here targets the dev `docker-compose.yml` only because `.env` sets
`COMPOSE_FILE=docker-compose.yml`; without it Compose prefers the production `compose.yaml`
and fails on `DOMAIN` (trap #54). A fresh clone has no `.env` yet — `cp .env.example .env`
before the first `up`.

DB boots **empty by design**. Seed only when asked. Seeded logins:
`dave@example.com` / `password`, `bove@example.com` / `password`, `peve@example.com` / `password`.

## Request lifecycle

```
Browser
  ├── HTTP  → nginx :80 → php-fpm (app) → Postgres / Redis
  ├── WS    → Reverb :8080   (message + reaction + presence broadcasts)
  └── HMR   → Vite :5173     (dev only)
worker container: php artisan queue:work   (processes broadcast jobs)
```

Page loads go through Inertia (controller returns `Inertia::render`, props hydrate
a React page). Mutations (send/edit/delete/react/upload) go through `/api/*` via
axios. There is no REST layer for page navigation — don't add one.

## Directory map

Outline only — the annotated per-file version is
[docs/directory-map.md](docs/directory-map.md).

```
app/
  Events/                 ShouldBroadcast events
  Http/Controllers/Web/   Inertia page controllers (return Inertia::render)
  Http/Controllers/Api/   JSON controllers (axios targets) — thin translators over Services/
  Http/Middleware/        HandleInertiaRequests (shared props), EnsureEmailIsVerifiedIfRequired
  Jobs/  Mail/            queued, run by the `worker` container
  Models/                 all UUID-keyed (HasUuids)
  Policies/               authorization beyond simple membership checks
  Providers/              App / Feature / ChannelType service providers
  Services/               {Operation}Service — where an operation lives and is authorized
  Support/                Permission*, ChannelTypes/, Capabilities/, Gifs/, Theme/, ChannelFocus
bootstrap/app.php         THE wiring file — routing, middleware groups
config/                   hand-written; app.php has NO 'providers' key (trap)
database/                 factories/ (one per model), migrations/ (UUID PKs), seeders/ (never automatic)
docker/                   app/Dockerfile (multi-target), app/entrypoint.sh, nginx/default.conf
resources/
  css/app.css             theme variables + @layer base only
  views/                  app.blade.php, emails/ (plain Blade)
  js/
    app.tsx               Inertia bootstrap; owns the global presence + room subscriptions
    pages/                one file per Inertia page
    components/           chat/ layout/ roles/ rooms/ messages/ settings/ voice/ sidebar/ gif/ emoji/ ui/
    hooks/                useChat, useNotifications, useChannelFocus, useMarkRead, useVoiceChannel…
    services/             api.ts (the only axios caller), echo.ts (Reverb), channelTypes.tsx
                          (frontend type registry), messageCache/messageActions, webrtc, theme…
    stores/               Zustand stores
    types/                shared interfaces + Inertia page-prop types
    **/*.test.ts(x)       co-located next to the file under test
routes/                   web.php (Inertia), api.php (/api/*, session auth), channels.php (broadcast auth)
tests/                    Feature/<area>/ (real HTTP kernel), Unit/Models/, Unit/Support/
```

## Conventions

Cross-cutting rules, stated briefly. Each has a fuller entry with its reasoning
in [docs/conventions.md](docs/conventions.md); feature-specific conventions
live in that feature's doc.

**Data and backend**

- **UUIDs everywhere.** Every model uses `HasUuids`; every migration uses
  `$table->uuid('id')->primary()` and `foreignUuid(...)`. Never auto-increment
  ids or `id()` on a domain table.
- **Messages are scoped** by `channel_id` OR `conversation_id`, never both. See
  `docs/conversations-and-invites.md` for the membership checks every
  message-adjacent endpoint makes.
- **Operations live in `app/Services/{Operation}Service`**, which authorizes
  first and then acts. Api controllers only validate, call the Service, and
  return JSON. See `docs/service-layer.md`.
- **User-facing error text comes only from `App\Exceptions\UserFacingException`
  (→ 422).** Api controllers catch exactly that type. Never build a 422 message
  from a broader catch — anything else must bubble to a generic 500. The
  frontend displays only a 422's `message`.
- **Commenting is parameter-gated, not capability-gated.** Whether comments are
  allowed is `channels.settings.comments_enabled`; who may comment is the
  standalone `Permission::Comment`, independent of ordinary posting. Both are
  required. Don't add a `text.*` capability for it. See
  `docs/comments-and-voting.md`.
- **Write-heavy `/api/*` routes use named per-user rate limiters**
  (`messages`, `uploads`, `reactions`, `invites`, `conversations`; registered in
  `AppServiceProvider::boot()`, limits in `config/rate_limits.php`), not a
  global `throttle:api`. A new write route opts in with
  `->middleware('throttle:<name>')`. Don't throttle GETs or heartbeats.
- **Login takes one `login` field** holding an email or a username;
  `AuthController::login` disambiguates on `@` (usernames can't contain it).
  Validation errors key off `login`. Don't reintroduce a separate `email` field.
- **The display name is `APP_NAME`, never a hardcoded string.** Backend reads
  `config('app.name')`; React gets it as the shared `appName` prop, and
  `app.tsx` reads the `<meta name="app-name">` tag for the page title.

**Uploads and files**

- **Message attachments go to the private `local` disk, never `public`**, and
  are served only through the authorized `GET /attachments/{attachment}` route —
  never a direct storage URL. `UploadController` hardcodes `local` regardless of
  `FILESYSTEM_DISK`. See `docs/attachments.md`.
- **Images are compressed client-side before upload**, inside
  `services/api.ts`'s `uploadFile` (`services/imageCompression.ts`), so every
  caller gets it. GIF, SVG and files under 300 KB are skipped; it fails open to
  the original file. Video is not compressed.
- **Avatars have their own upload path**, separate from attachments:
  `AvatarUploadControl` → `POST /api/avatars` → `AvatarService`. The plain URL
  text input stays as a fallback. See `docs/avatars.md`.
- **The upload size limit is one config value**: `config/uploads.php`'s
  `max_size_kb` (`UPLOAD_MAX_SIZE_KB`), validated server-side and shared to the
  frontend as `maxUploadSizeBytes`. The nginx and php.ini limits are hardcoded
  ceilings above it — raising the env var means raising those too.

**Realtime and messages**

- **Broadcasts use `->toOthers()`.** The sender adds their own message from the
  HTTP response; the socket informs everyone else. Keep `useMessages.add`'s
  dup-guard on id.
- **Echo listeners use a leading dot** (`.MessageSent`) to match `broadcastAs()`
  names without the `App\Events` prefix.
- **The Zustand message store is keyed by scopeId**, reducer-style: `setWindow /
  prependOlder / appendNewer / add / insert / update / remove / setReactions`.
- **Message history is cursor-paginated both ways**, 50/page (`?before=` or
  `?after=`, never both). The client holds a *window* of at most 150 messages;
  a window with `hasNewer` true is detached from the live tail, which suppresses
  live appends and shows jump-to-present. Fetched pages are served from
  `services/messageCache.ts`. Read `docs/messages-and-pagination.md` before
  touching `useChat`, `MessageList`'s scroll anchoring, or the cursor contract.
- **"Go to message" is the one way to land on a specific message** — the
  `?around=` cursor, `useChat.jumpToMessage`, and `MessageList`'s `scrollTo`
  prop. Reply-preview clicks and direct links (`GET /messages/{message}`) use
  it; search results or pinned messages must reuse it, not grow a parallel path.
- **Reader-triggered mutations are optimistic**: reactions, edits and deletes go
  through `services/messageActions.ts` (write → await → reconcile or restore).
  Never call `api.addReaction`/`editMessage`/`deleteMessage` from a component.

**Frontend and UI**

- **Every color, radius, border width, and typography value is a themed CSS
  variable**, reached through Tailwind tokens (`bg-second`, `rounded-lg`,
  `text-text-muted`). Never hardcode a hex color or pixel radius/border — use an
  existing token or add one to `app.css`/`tailwind.config.js`. Backgrounds are
  named by prominence (`primary` → `sixth`); the accent is a family
  (`accent-primary/secondary/tertiary`). A 0-width `border-panel` on chrome
  regions is a real theme-controlled affordance, not dead code. Presets and
  per-user overrides are applied at runtime. See `docs/theming.md`.
- **Utility classes go inline in JSX.** No `@layer components` classes —
  `app.css` holds only `@layer base` and the theme variables. Repeat the literal
  class string; use `clsx(...)` for conditional variants.
- **UI icons are `lucide-react` components, never emoji**, sized with Tailwind
  and inheriting color from surrounding text. Emoji appear only in user content
  and the emoji picker. An icon-only button needs a `title` or `aria-label`.
  `ChannelTypeDescriptor.icon` is a component, not a string.
- **`MessageInput` owns a composer-scoped error stack** — local state, one
  closable card per error, not a global toast system. Every send-step failure
  pushes into it via `describeApiError()`; it clears at the start of the next
  send. In `pushError`, capture the id before calling `setErrors`.
- **`RoomRail` is a horizontal bar across the top of every authenticated page**
  (`h-room-rail`, 56px), rendered via the shared `AppShell`, which also owns the
  inline-vs-drawer behavior of the sidebar and member list. See
  `docs/responsive-layout.md` before touching either.

## Testing

Run all three checks before committing: `php artisan test`, `npm run test`,
and `npx tsc --noEmit` (see `## Run commands`). Full conventions:
[docs/testing.md](docs/testing.md).

- **Backend: PHPUnit, no Pest.** Runs on in-memory SQLite with the `null`
  broadcaster, `sync` queue and `array` cache/session — it never touches dev
  Postgres/Redis.
- Every model gets a factory (`HasFactory`) in the same change.
- Feature tests use `RefreshDatabase` and go through the real HTTP kernel
  (`$this->postJson(...)`), never a direct controller call.
- Assert broadcasts with `Event::fake([...])` + `Event::assertDispatched(...)`.
- Tests touching `App\Support\ChannelFocus` must `Cache::flush()` in `setUp()`.
- **Frontend: Vitest + Testing Library + jsdom**, tests co-located as
  `*.test.ts(x)`. Mock `@/services/api` and `@/services/echo` with `vi.mock`;
  reset Zustand stores with `useStore.setState(...)` in `beforeEach`.
- **Live verification:** no browser automation is set up in this repo — don't
  look for it. Drive the running stack over HTTP with `curl` and a cookie jar,
  use throwaway data and clean it up, and report it as HTTP-level verification.
  Steps are in `docs/testing.md`.

## Traps already hit — do NOT reintroduce

55 full write-ups live in [docs/traps.md](docs/traps.md), grouped by subsystem
and numbered (`trap #N` anywhere in this repo refers to that file). **Read the
group's entries before touching adjacent code.** What each group covers:

- **Infrastructure, Docker, Laravel bootstrap** — empty `providers` key in
  `config/app.php`, named-volume ownership, no Horizon, seeding never automatic,
  `.env` reload timing for `worker`/`reverb`, config-merging surprises
  (`mail.php`/`services.php`), migrations not auto-applying to the dev DB,
  rebuilding one of `app`/`worker`/`reverb` without the others, Postgres-volume
  rename, nginx's 1 MB default body size, `app_storage` must be mounted into
  `nginx` too, bare `docker compose` resolving to the production file.
- **Model/table naming** — `CustomEmoji` pluralizer collision,
  `user_notifications` vs. Laravel's reserved `notifications`,
  `UserOAuthIdentity` → `user_oauth_identities`.
- **Auth & sessions** — stateful Sanctum requirements, the `Referer` header a
  manual `curl` session needs.
- **Frontend/CSS** — `@apply group`, `min-h-0` on flex sidebars, the
  `@routes`/Ziggy Blade trap, Inertia's page glob picking up `*.test.tsx`,
  `min-h-screen` vs `h-screen`.
- **Testing** — Vitest 4 constructor-mock semantics, `forks` pool instability
  (pin `threads`), `assertJsonFragment` cross-element false positives.
- **Realtime & presence** — `Broadcast::channel()` boot-time registration,
  `REVERB_HOST` vs `VITE_REVERB_HOST`, presence subscribed from `app.tsx` only.
- **Voice** ([docs/voice.md](docs/voice.md)) — no `VITE_TURN_*`, `.here()`
  firing once, presence subscription ≠ call membership, shared hooks and
  unmount side effects, roster teardown grace period, live vs. captured-at-join
  settings, peak-hold metering, `null` as a meaningful stored value, the
  activation gate analysing a clone of the mic track, remote audio living at
  app level (`VoiceAudioHost`), coturn's two-part `--external-ip`, an
  `AudioContext` created after an `await` starting suspended on mobile.
- **Status** ([docs/status.md](docs/status.md)) — presence events fire once per
  connection; stored `users.status` is not online-ness — derive it from the
  `presence.global` roster via `resolvePresence()`/`rosterLoaded`.
- **Messages & pagination** — record *why* something is missing instead of
  inferring it, the `has_older`/`has_newer` rename, `offsetTop`'s
  `offsetParent` requirement.
- **Roles & permissions** ([docs/roles-and-permissions.md](docs/roles-and-permissions.md))
  — `Rule::exists()->where()` on a boolean column, `attach()`/`sync()` bypassing
  `HasUuids` on a UUID-PK pivot, an `if ($role->room)` safety net going dead once
  `room_id` became nullable, a DB column default missing on a freshly
  `create()`d model until refreshed.
- **Notifications** — a preference category with no `Notification::notify()`
  producer is silently inert (trap #24; the same shape applies to permissions
  and capabilities with no enforcement site).
- **Channel types & capabilities** — `channels.type` has no DB-level enum
  constraint.

## Adding things

Step-by-step recipes are in [docs/recipes.md](docs/recipes.md) — read the
matching one first. The rules they share:

- **New model:** UUID-PK migration → `HasUuids` model → factory → relations both ways.
- **New page:** Web controller `Inertia::render` → `pages/Folder/Name.tsx` →
  route in `routes/web.php` → prop interface in `types/index.ts`.
- **New `/api` endpoint:** under the `auth` group in `routes/api.php`, with an
  axios wrapper in `services/api.ts`. Never call axios inline in a component.
- **New operation:** in a Service that authorizes first, not inline in a controller.
- **New realtime action:** broadcast event with `->toOthers()` → `.EventName`
  listener in `services/echo.ts` → store update.
- **New message mutation:** in `services/messageActions.ts`, patching
  `messageCache.ts` alongside the store.
- **New permission, capability, or notification category:** declaring it does
  nothing by itself. Each needs a real enforcement or producer site, or it is
  silently inert (trap #24). Compute `can_xxx` server-side and pass it as a
  prop; never re-implement a permission check in JS.
- **New channel type or Feature:** see the recipe and
  `docs/build-a-channel-type.md`. Capability keys are effectively permanent once
  shipped.
- **Anything voice-adjacent:** read the voice recipe and `docs/voice.md` first —
  signaling is whispered, never a new `ShouldBroadcast` event.
- **Every one of these:** add the test and update the docs in the same change.

## Planned work

Scoped-but-unbuilt features are listed in
[docs/planned-work.md](docs/planned-work.md). **They are plans, not tasks.** Do
not implement any of them unless the user explicitly asks for it by name — not
as a side effect of touching nearby code, and not because it is written down.
Each is a real architectural commitment and needs its own go-ahead.

## Deployment and env vars

Full detail, including every environment variable:
[docs/deployment.md](docs/deployment.md). The rules that matter day to day:

- **Two compose files.** `docker-compose.yml` is local dev (bind-mounted source,
  `vite` and `mailpit` containers). `compose.yaml` is production (images built
  from `docker/app/Dockerfile`, routed by `caddy-docker-proxy` labels, all
  settings from environment). Keep them separate.
- **Service ports bind to `127.0.0.1`, never `0.0.0.0`** — only `coturn` is
  directly exposed. `trustProxies('*')` in `bootstrap/app.php` is safe only
  while that holds; narrow it before exposing any other port.
- **`/app/*` is reserved for Reverb** on the app's hostname in production. Never
  add a Laravel route under it.
- **Production secrets have no defaults** (`APP_KEY`, `DB_PASSWORD`,
  `REVERB_APP_KEY`, `REVERB_APP_SECRET`, `TURN_SECRET`, `DOMAIN`) and fail the
  deploy loudly if unset.
- **Env vars** are listed with their defaults and gotchas in
  `docs/deployment.md`'s "Env vars that matter" — add any new one there.
