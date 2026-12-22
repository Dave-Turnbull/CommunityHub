# Deployment and environment variables

[← All docs](README.md) · See also: [voice.md](voice.md) ·
[auth-and-sso.md](auth-and-sso.md) · [notifications.md](notifications.md) · [traps.md](traps.md)

The two compose files and what each is for, the rules any reverse-proxied deployment
must follow, and every environment variable the app reads.

## Deploying behind a reverse proxy

Two separate compose files, not one file for both jobs. Both sit in the repo root and
Compose prefers `compose.yaml`, so dev relies on `COMPOSE_FILE=docker-compose.yml` in
`.env`/`.env.example`; a production git checkout has no `.env`, so it gets `compose.yaml`
(see trap #54):

- **`docker-compose.yml`** — local dev. Bind-mounts the repo (`.:/var/www/html`)
  into `app`/`nginx`/`reverb`/`worker`, runs a `vite` dev-server container for
  HMR, and has no build step of its own. `app`/`postgres`/`redis`/`reverb`/
  `mailpit`/`vite` ports are bound to `127.0.0.1`, not `0.0.0.0`.
- **`compose.yaml`** — production, meant for Komodo's "auto deploy from git" (or
  any git-based compose deploy) behind a `caddy-docker-proxy` instance already
  running on the host. It builds two named targets out of the *same*
  `docker/app/Dockerfile` — `app_runtime` (php-fpm; used by `app`/`reverb`/
  `worker`) and `nginx_runtime` (nginx + the real `npm run build` output baked
  in at image-build time, via a `node_build` stage) — rather than bind-mounting
  source, since a fresh git checkout has none of `vendor/`, `node_modules/`,
  `public/build`, or `.env` (all gitignored). There is no `vite`/`mailpit`
  service in this file. Every Laravel setting is threaded in through
  `environment:` (the `x-laravel-env` YAML anchor) so Komodo's env-var UI is
  the one place to configure secrets — `APP_KEY`/`DB_PASSWORD`/
  `REVERB_APP_KEY`/`REVERB_APP_SECRET`/`TURN_SECRET` have no default and fail
  the deploy loudly if unset (so is `DOMAIN` itself — the apex domain, with
  no default). `nginx` and `reverb` carry `caddy` labels for the same site
  (`chat.$DOMAIN`) and join an external `caddy` docker network (must already
  exist, with the Caddy container attached) — Reverb shares nginx's host
  rather than getting its own subdomain: its labels add a `/app/*` route
  (the Pusher protocol's fixed WebSocket path, see
  `resources/js/services/echo.ts`) to that site, so a hostname-scoped auth
  layer in front of the app (e.g. Cloudflare Access, whose cookie is
  per-hostname) covers the socket too — a separate `ws.` host behind the
  same login never connects, since a WebSocket handshake can't follow a
  login redirect. `/app/*` is reserved on that host as a result — never add
  a Laravel route under it. `VITE_REVERB_PORT=443` (through Caddy)
  while the internal `REVERB_PORT` stays `8080` — same REVERB_HOST-vs-
  VITE_REVERB_HOST split as the general guidance below, just automated via env
  vars instead of hand-set per environment. Authentik's `AUTHENTIK_*` vars are
  wired the same way, off by default (`AUTHENTIK_ENABLED=false`). `coturn`
  runs on the bridge network with `--external-ip` set (auto-detected, or
  `TURN_EXTERNAL_IP`) so relay candidates carry the public IP, not the
  container's private one — voice relay also needs a DNS-only record for
  `TURN_PUBLIC_HOST` and the TURN ports open to the internet (docs/voice.md's
  "Production relay"). See the comment block at the top of `compose.yaml` for
  the full rationale.

The general rule either file's production-facing services must follow:
`app`/`postgres`/`redis`/`reverb`/`mailpit`/`vite` ports stay bound to
`127.0.0.1` on the host, not `0.0.0.0` — none of them should ever be reachable
directly from outside the host (a reverse proxy — Caddy via `compose.yaml`'s
labels, or a hand-run one in front of `docker-compose.yml` — routes to
`127.0.0.1:8000`/HTTP and `127.0.0.1:8080`/Reverb, the latter needing
WebSocket `Upgrade`/`Connection` headers passed through since Reverb isn't
behind the app's `nginx` container; Caddy's `reverse_proxy` does this
automatically). `coturn`'s ports are the one exception left bound to
`0.0.0.0` in both files — WebRTC media relay is UDP/TCP, not something an
HTTP reverse proxy can front, so it must stay directly reachable by real
clients. `bootstrap/app.php` trusts `*` for `trustProxies()` specifically
because of this — that's only safe as long as the port bindings above stay
loopback-only. If you ever need to expose one of those ports publicly again,
narrow `trustProxies()` to the actual proxy IP/CIDR first. Also set, per
environment (`compose.yaml` does this via env vars; a hand-rolled proxy in
front of `docker-compose.yml` needs it set some other way): `APP_URL` (real
public URL), `SANCTUM_STATEFUL_DOMAINS` (real domain), `SESSION_SECURE_COOKIE=true`,
`VITE_REVERB_HOST`/`VITE_REVERB_SCHEME`/`TURN_PUBLIC_HOST` (the public domain
instead of `localhost`).

## Env vars that matter

`APP_NAME` (default `CommunityHub` — the one knob for the display name; see
[conventions.md](conventions.md) on how it's threaded to the frontend. `DB_DATABASE`/`DB_USERNAME`/
`REVERB_APP_ID` etc. deliberately do **not** derive from it — they default to the
plain lowercase `communityhub` literal instead, since Postgres/Reverb identifiers
don't tolerate arbitrary display-name casing/spacing and coupling them to `APP_NAME`
would make renaming the display name a database-migration hazard),
`APP_KEY` (auto-generated on boot), `DB_*` (host `postgres`), `REDIS_HOST=redis`,
`BROADCAST_CONNECTION=reverb`, `REVERB_APP_ID`/`REVERB_APP_KEY`/`REVERB_APP_SECRET`,
`REVERB_HOST` (server-side — the docker-compose service name `reverb`, used by
`app`/`worker` to publish events; **not** the same value as `VITE_REVERB_HOST`,
which is `localhost` for the browser — see trap #21) + `REVERB_PORT`/`REVERB_SCHEME`
+ matching `VITE_REVERB_*`, `REVERB_SCALING_ENABLED` (Redis-backed Reverb pub/sub
scaling, `config/reverb.php` `servers.reverb.scaling`, `true` here since Redis is
already a hard dependency — lets multiple Reverb instances share subscriber state),
`FILESYSTEM_DISK` (`public` dev / `r2` prod), `AWS_*` for R2,
`UPLOAD_MAX_SIZE_KB` (default 102400, i.e. 100 MB — `config/uploads.php`'s `max_size_kb`,
the real upload size limit; raising it also means raising `docker/nginx/default.conf`'s
`client_max_body_size` and `docker/app/php.ini`'s `upload_max_filesize`/`post_max_size`,
see [conventions.md](conventions.md)),
`UPLOAD_ALLOWED_MIMES` (default `jpeg,png,gif,webp,mp4,webm,mov,mp3,wav,ogg,pdf,txt,zip`
— `config/uploads.php`'s `allowed_mimes`; deliberately excludes `svg`/`html`/`htm`, see
`UploadController`'s doc-comment for why),
`RATE_LIMIT_MESSAGES_PER_MINUTE`/`RATE_LIMIT_UPLOADS_PER_MINUTE`/
`RATE_LIMIT_REACTIONS_PER_MINUTE`/`RATE_LIMIT_INVITES_PER_MINUTE`/
`RATE_LIMIT_CONVERSATIONS_PER_MINUTE` (per-user API write ceilings, defaults 60/30/120/20/20 —
`config/rate_limits.php`), `CORS_ALLOWED_ORIGINS` (comma-separated,
empty by default — `config/cors.php` always allows `APP_URL` itself; this adds any
additional origin, e.g. a future separate mobile app, that also needs credentialed
access to `api/*`/`sanctum/csrf-cookie`/`broadcasting/auth`),
`SIGNUP_MANUAL_ENABLED`/`SIGNUP_EMAIL_INVITE_ENABLED`/`SIGNUP_OAUTH_ENABLED` (all
default `true` — `config/registration.php`; first-boot defaults only, seeding
`InstanceSetting`'s single row the first time it's read — see
`docs/conversations-and-invites.md`'s "Server invites" for how an admin overrides
them afterward from Settings without touching these env vars again),
`EMAIL_VERIFICATION_ENABLED` (default `false` — `config/verification.php`; a live
runtime toggle, not a boot-time one — see `EnsureEmailIsVerifiedIfRequired`),
`AUTHENTIK_ENABLED`/`AUTHENTIK_CLIENT_ID`/`AUTHENTIK_CLIENT_SECRET`/`AUTHENTIK_BASE_URL`
(no working default — Authentik login 404s until all of these are set, see
`docs/auth-and-sso.md`) + `AUTHENTIK_REDIRECT_URI` (optional override, defaults to
`{APP_URL}/auth/authentik/callback`),
`MAIL_MAILER=mailpit` (dev default; other options: `smtp`, `ses`, `log`, `array`
— see README's `## Email`) + `MAIL_HOST`/`MAIL_PORT`/`MAIL_USERNAME`/
`MAIL_PASSWORD`/`MAIL_ENCRYPTION` (used by `mailpit`/`smtp`) +
`MAIL_SES_KEY`/`MAIL_SES_SECRET`/`MAIL_SES_REGION` (only `ses`, kept separate
from the R2 `AWS_*` vars — see trap #19) + `MAIL_FROM_ADDRESS`/`MAIL_FROM_NAME`.
`TURN_SECRET`/`TURN_REALM`/`TURN_PORT` (server-side — also consumed directly by the
`coturn` docker-compose service's `command:` args, via compose's own `.env`
substitution, separate from Laravel's dotenv reading the same file) +
`TURN_PUBLIC_HOST` (the browser-facing value, `localhost` in dev, read by PHP to
build the ICE servers JSON response — **no** `VITE_TURN_*` pair exists, see trap #31) +
`TURN_EXTERNAL_IP` (production `compose.yaml` only, optional — the public IP coturn's
`--external-ip` advertises in relay candidates; defaults to the coturn image's own
`detect-external-ip`, set it explicitly when that fails or picks the wrong address — see
docs/voice.md's "Production relay"),
`COMPOSE_FILE` (`docker-compose.yml` in `.env`/`.env.example` — read by Docker Compose
itself, not Laravel; makes bare `docker compose` use the dev file instead of the
production `compose.yaml`, see trap #54).
`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (no default — empty means push notifications
stay disabled; generate a pair with `php artisan push:vapid-keys`) + `VAPID_SUBJECT`
(default `mailto:admin@example.com`) — `config/push.php`, see
`docs/notifications.md`'s "Push delivery".
