# Avatars: cropped-image upload for users, rooms and conversations

[← All docs](README.md) · See also: [attachments.md](attachments.md) ·
[service-layer.md](service-layer.md) · [roles-and-permissions.md](roles-and-permissions.md) ·
[conversations-and-invites.md](conversations-and-invites.md)

How a user's avatar, a room's icon, or a conversation's icon gets uploaded and cropped
client-side, stored, served, and cleaned up on replacement — distinct from the
message-attachment path in `attachments.md`, which is message-scoped and not reusable
here.

## Why a separate path from attachments

`AttachmentPolicy`/`Attachment` are scoped to "is this file on a message I can see" —
there is no message here, and `users.avatar_url`/`rooms.icon_url`/`conversations.icon_url`
are plain nullable URL columns. Upload is the only way those columns can be set today —
see "No plain-URL entry" below.

## No plain-URL entry

Earlier revisions let a user paste an arbitrary remote URL into a text input alongside
the upload control, and the backend accepted `avatar_url`/`icon_url` straight through
`PATCH /settings` and `PATCH/POST /api/rooms`. Both are gone: `SettingsController::update`
no longer validates `avatar_url` at all, and `Api\RoomController::update` /
`Web\RoomController::store` no longer validate `icon_url` — any such key in the request is
silently dropped, never reaching the column. `AvatarUploadControl` (crop-upload) and
`DELETE /api/avatars` (remove, see below) are the only two ways either column changes
going forward. The columns themselves stay nullable strings rather than a dedicated
"avatar id" FK, so a value set before this change (a legacy pasted URL) keeps rendering —
nothing retroactively clears it.

## Client-side crop and export

`AvatarUploadControl` (`resources/js/components/ui/AvatarUploadControl.tsx`) is the one
reusable control, used from the user profile tab, a room's settings Overview tab, and (once
one exists) a group conversation's icon editor:

1. A file input accepts `image/jpeg`, `image/png`, `image/webp`, `image/gif` — anything
   else (notably `image/svg+xml`) is rejected client-side before any upload attempt, since
   an inline-served SVG would be a stored-XSS vector exactly like an attachment one would
   be (see `attachments.md`).
2. The chosen file opens a crop modal (`react-easy-crop`, `aspect={1}`, `cropShape="round"`,
   zoom bounded 1–3) so the user picks a square region interactively rather than uploading a
   server-side crop guess. A visible range slider (`aria-label="Zoom"`) drives the same
   `zoom`/`onZoomChange` state the scroll-wheel/pinch gestures already do — all three stay
   in sync since they share one piece of state.
3. On confirm, `cropAndExportAvatar()` (`resources/js/services/imageCompression.ts`) draws
   the chosen crop rectangle onto a canvas sized to at most 512×512 and re-encodes it as
   webp. It extends the same canvas decode/draw/encode pipeline `compressImageFile()` (the
   message-attachment compressor) already uses, rather than duplicating it, but differs in
   two ways: it always runs (no size-skip, no "not smaller, keep the original" bail-out —
   the point is a known square size, not conditional shrinking), and it deliberately
   flattens an animated GIF to the one frame the canvas draw captures, which is the intended
   "static frame" behavior for an avatar, not a bug.
4. What happens to the exported file next depends on the control's mode (set by which
   props the caller passes, mutually exclusive):
   - **Upload mode** (`targetId` + `onUploaded`): the file is posted to `POST /api/avatars`;
     the resulting served URL is handed back via `onUploaded(url)`.
   - **Deferred mode** (`onCropped` instead): the exported file itself is handed back via
     `onCropped(file)` with no upload — for `Rooms/Create.tsx`, the one caller with no
     target id yet (see below).

### Room creation's deferred upload

A room has no id until `Web\RoomController::store` returns, so `Rooms/Create.tsx` can't
upload an icon the normal way. It renders `AvatarUploadControl` in deferred mode, holding
the cropped `File` in local state (plus an object-URL preview) until submit. On submit it:

1. Calls `createRoom()` (`resources/js/services/api.ts`), which posts to the web `/rooms`
   route with `Accept: application/json` — `Web\RoomController::store` checks
   `$request->wantsJson()` and returns `{room_id, redirect}` instead of following its
   normal Inertia redirect, specifically so the frontend can learn the new room's id before
   navigating away.
2. If an icon was chosen, uploads it via `uploadAvatar('room', room_id, file)` — the same
   call `AvatarUploadControl` would have made itself in upload mode.
3. Navigates to `redirect` (`router.visit`) regardless of whether step 2 succeeded — a
   failed icon upload must not lose the already-created room. A failure is surfaced as an
   inline error on the create form before navigating; the icon can be retried afterward
   from the room's own settings panel.

A plain `post('/rooms')` (no `Accept: application/json`, e.g. a non-JS form submit or any
existing test) still gets the original redirect-only response — the JSON branch is
additive, not a behavior change for that path.

## Server-side storage and authorization

`Api\AvatarController::store` validates the request shape (`purpose` in
`user`/`room`/`conversation`, a `target_id`, and a `file` restricted to
`jpeg,png,webp,gif` and 2MB) and hands off to `AvatarService::upload`, which — per
`service-layer.md` — does the actual authorization as its first act, one branch per
purpose:

- `purpose=user`: self only (`$actor->id === $targetId`).
- `purpose=room`: `RoomPolicy::update` (the `ManageRoom` permission).
- `purpose=conversation`: the conversation has no existing icon-editing surface or policy
  of its own, so this gates on plain participancy (`Conversation::hasParticipant`), the
  same check `ConversationController`'s message-sending path uses.

After authorization, the service re-checks the image is decodable and within a sane
dimension ceiling via `getimagesize()`, stores it under `avatars/` on the private `local`
disk (never `public`, matching attachments) with a hashed filename, and creates an `Avatar`
row (`owner_type`, `owner_id`, `path`, `mime_type`). It then sets the target's
`avatar_url`/`icon_url` to the new `Avatar`'s served URL.

## Serving

`Avatar::url` is a computed accessor (`route('avatars.show', ...)`), same pattern as
`Attachment::url` — never a raw storage path. `Web\AvatarController::show` serves the bytes
with `Content-Disposition: inline` and the same `X-Content-Type-Options: nosniff` header
`AttachmentController` sets. Unlike an attachment, an avatar carries no
per-avatar visibility check beyond the route's `auth` middleware group — a user/room/
conversation's avatar is exactly as visible as the user/room/conversation itself already
is, so any authenticated user may fetch any avatar's bytes by id.

## Cleanup on replacement and removal

Replacing an avatar (a new upload) or removing one (`DELETE /api/avatars`, see below)
deletes the previous file+row, but only when the previous value was genuinely a
previously-uploaded avatar for that same owner — never when it was an arbitrary remote URL
(a legacy value predating this feature's upload-only change). `Avatar::idFromUrl()` parses
the old column value: if it matches the `/avatars/{uuid}` shape `Avatar::url` produces, and
an `Avatar` row with that id and the same `owner_type`/`owner_id` still exists, its file is
deleted from disk and the row is deleted (not soft). On replacement this happens after the
target's column already points at the new one; on removal, after the column is nulled. A
remote URL that happens to end in something uuid-shaped still won't match unless it also
has an `Avatar` row recorded for this exact owner, since `idFromUrl` alone isn't enough —
`AvatarService::deleteIfOwnedBy` re-checks ownership before touching anything.

One known gap: a legacy remote URL set before the upload-only change can't be
distinguished from a future orphaned reference by shape alone — both are "just a string
that isn't an owned `Avatar` row" to `idFromUrl`, so removing one simply clears the column,
same as removing any other non-owned value.

## Removal

`DELETE /api/avatars` (`Api\AvatarController::destroy`, `{purpose, target_id}` body) clears
the target's `avatar_url`/`icon_url` to `null` via `AvatarService::remove` — the same
per-purpose authorization as `upload()` (self-only / `ManageRoom` / participancy), then the
same owned-file cleanup described above. The UI affordance is a "Remove" button rendered
beside `AvatarUploadControl` on the Settings profile tab and `RoomSettingsPanel`'s Overview
tab, shown only when the target currently has a value set.

## Tests

| | |
| --- | --- |
| `tests/Feature/Uploads/AvatarUploadTest.php` | authorization per purpose (self-only, `ManageRoom`, participancy — each with a rejection case) for both upload and removal, mime/size rejection, cleanup on replacing/removing a previously-uploaded avatar vs. leaving/clearing an arbitrary remote URL, serving requires authentication |
| `tests/Feature/Settings/SettingsTest.php` | `avatar_url` is not accepted through `PATCH /settings` |
| `tests/Feature/Rooms/RoomUpdateTest.php` | `icon_url` is not accepted through `PATCH /api/rooms/{room}` |
| `tests/Feature/Rooms/RoomCreationTest.php` | `icon_url` is not accepted on create; a JSON request to `POST /rooms` gets `{room_id, redirect}` instead of a redirect |
| `resources/js/services/imageCompression.test.ts` | `cropAndExportAvatar`'s canvas export (crop rectangle, square capped at 512px, webp output, error paths) |
| `resources/js/components/ui/AvatarUploadControl.test.tsx` | mime rejection before the crop modal opens, the crop-confirm-upload happy path, an upload failure surfaced inline, the disabled trigger, the zoom slider's bounds, deferred mode handing the file back instead of uploading |
| `resources/js/pages/Rooms/Create.test.tsx` | create-then-upload-icon happy path, navigating to the new room even when the icon upload fails, the blank-name disabled state |
| `resources/js/pages/Settings/Index.test.tsx` | the Remove button's visibility and its `deleteAvatar` call |
| `resources/js/components/layout/RoomSettingsPanel.test.tsx` | the Remove button's visibility, its `deleteAvatar` call, and the reload after it |
