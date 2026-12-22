# Testing

[← All docs](README.md) · See also: [traps.md](traps.md) · [quickstart.md](quickstart.md) ·
[recipes.md](recipes.md)

How the backend and frontend suites are set up, the conventions every test follows,
and how to verify a change against the live dev stack without a browser. Run commands
are in `CLAUDE.md`'s `## Run commands`.

**Backend — PHPUnit, no Pest.** `phpunit.xml` points every test run at an
in-memory SQLite DB (`DB_CONNECTION=sqlite`, `DB_DATABASE=:memory:`) with
`BROADCAST_CONNECTION=null`, `QUEUE_CONNECTION=sync`, `SESSION_DRIVER=array`,
`CACHE_STORE=array` — the suite never touches the dev Postgres/Redis data and
needs nothing running beyond the `app` container. The cache store is in-memory on
purpose: route throttles (`/register` is 3/min) count in the cache, so a store that
outlives the process makes back-to-back or concurrent suite runs trip rate limits in
unrelated tests.
- Every domain model has a matching factory in `database/factories/` and uses
  `HasFactory`. Add both together for any new model.
- Feature tests use `RefreshDatabase` and go through the real HTTP kernel
  (`$this->post(...)`, `->postJson(...)`) rather than calling controllers
  directly — that's what actually exercises route middleware/authorization.
- Assert broadcasts with `Event::fake([SomeEvent::class])` +
  `Event::assertDispatched(...)`; don't try to assert on the actual socket
  payload since the suite runs on the `null` broadcaster.
- `Inertia::render` assertions (`assertInertia(fn (Assert $page) => ...)`) need
  `config/inertia.php` to point at the real `resources/js/pages` (lowercase) —
  see [traps.md](traps.md) if this starts failing with "component file does not exist".
- To test `routes/channels.php` authorization (i.e. hit `/broadcasting/auth`
  for real), see `tests/Feature/Broadcasting/ChannelAuthTest.php` — the null
  broadcaster can't exercise it, so that test swaps in the `reverb` driver
  with throwaway credentials and re-requires `routes/channels.php`.
- Any test touching `App\Support\ChannelFocus` (directly or via a controller that uses
  it) should `Cache::flush()` in `setUp()` — it has no `RefreshDatabase`-style
  auto-reset since it's not backed by the database, and stale keys from an earlier test
  in the same run will otherwise leak in.

**Frontend — Vitest + Testing Library + jsdom.** Config lives in
`vitest.config.ts` (not merged into `vite.config.ts`, to keep the dev-server
config separate from test config). Tests are co-located as `*.test.ts` /
`*.test.tsx` next to the file they cover, not in a parallel `__tests__` tree.
- Mock `@/services/api` and `@/services/echo` with `vi.mock(...)` in
  component/hook tests — never let a test hit real `axios` or construct a
  real `Echo` instance.
- Zustand stores are plain modules; reset state with `useStore.setState(...)`
  in `beforeEach` rather than remounting providers.
- `@testing-library/jest-dom` matchers are loaded globally via
  `resources/js/test/setup.ts` — no per-file import needed. That file also stubs
  `IntersectionObserver` (jsdom ships none, and `MessageList` constructs one per
  paging direction, so rendering a message list at all would otherwise throw). The
  stub observes nothing on purpose — a test that wants to prove paging happens
  should call the load handler rather than fake an intersection.

### Channel-type registry parity

The backend `ChannelTypeRegistry` and the frontend `REGISTRY` must declare the
same types with the same `label`, `order`, `category`, `description` and
`capabilities`. `tests/Feature/Channels/ChannelTypeSnapshotTest.php` checks that
`resources/js/services/channelTypes.backend.json` matches the backend, and
`resources/js/services/channelTypes.parity.test.ts` compares that file with
`REGISTRY`. The snapshot is generated, never hand-edited:

```bash
docker compose exec -e UPDATE_SNAPSHOTS=1 app php artisan test --filter=ChannelTypeSnapshotTest
```

**Manual/live verification (browser-driven changes, "verify this works").** No
`chromium-cli`/Playwright/other browser-automation tool is set up in this repo or its
sandbox — don't spend a turn checking for one each session, it isn't there. Go straight
to driving the real `docker compose` stack over HTTP instead, which is just as capable
of proving a change works and needs nothing installed:
- Log in with `curl` against the live `app` container (`http://localhost:8000`) using a
  cookie jar (`-c cookies.txt -b cookies.txt`) — fetch `/login` first for the
  `XSRF-TOKEN` cookie, URL-decode it, `POST /login` with it as the `X-XSRF-TOKEN`
  header. See trap #27 in [traps.md](traps.md) for the one non-obvious header this needs beyond that.
- Drive `/api/*` endpoints and Inertia page loads with the resulting cookie jar; for
  Inertia pages, `grep`/`python3 -m json.tool` the `data-page` attribute's JSON instead
  of trying to render React server-side.
- Prefer throwaway data over the seeded `alice`/`bob` accounts when a test needs to
  mutate state (register fresh users via `POST /register`, create a room via
  `POST /rooms`, join via `GET /join/{code}`) — clean it up with a `docker compose exec
  postgres psql` `DELETE` afterward so the dev DB returns to exactly what it was.
  Never guess a real human's account password to "test as them."
- This is a real substitute for a browser, not a lesser one — it exercises the actual
  routes/middleware/Postgres, catching the same class of bugs a screenshot would.
  Report it as what it is (HTTP-level verification) rather than implying a browser
  was driven, but don't withhold it waiting for tooling that doesn't exist here.
