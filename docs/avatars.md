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
are plain nullable URL columns a user has always been able to paste an arbitrary remote
URL into. That plain-URL entry method still works and isn't removed — the upload flow
below is an alternate, additive way to fill in the same column with a URL the app itself
served.

## Client-side crop and export

`AvatarUploadControl` (`resources/js/components/ui/AvatarUploadControl.tsx`) is the one
reusable control, used from the user profile tab, a room's settings Overview tab, and (once
one exists) a group conversation's icon editor:

1. A file input accepts `image/jpeg`, `image/png`, `image/webp`, `image/gif` — anything
   else (notably `image/svg+xml`) is rejected client-side before any upload attempt, since
   an inline-served SVG would be a stored-XSS vector exactly like an attachment one would
   be (see `attachments.md`).
2. The chosen file opens a crop modal (`react-easy-crop`, `aspect={1}`, `cropShape="round"`)
   so the user picks a square region interactively rather than uploading a server-side crop
   guess.
3. On confirm, `cropAndExportAvatar()` (`resources/js/services/imageCompression.ts`) draws
   the chosen crop rectangle onto a canvas sized to at most 512×512 and re-encodes it as
   webp. It extends the same canvas decode/draw/encode pipeline `compressImageFile()` (the
   message-attachment compressor) already uses, rather than duplicating it, but differs in
   two ways: it always runs (no size-skip, no "not smaller, keep the original" bail-out —
   the point is a known square size, not conditional shrinking), and it deliberately
   flattens an animated GIF to the one frame the canvas draw captures, which is the intended
   "static frame" behavior for an avatar, not a bug.
4. The exported file is posted to `POST /api/avatars`; the resulting URL is handed back to
   the caller via `onUploaded(url)`, which sets it into the enclosing form's existing
   `avatar_url`/`icon_url` field — indistinguishable, from the form's point of view, from the
   user having pasted that URL in by hand.

A room has no id yet at creation time (`Rooms/Create.tsx`), so `AvatarUploadControl` isn't
wired in there — the plain URL field is the only icon entry method until the room exists,
when its settings panel's control becomes available.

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

## Cleanup on replacement

Replacing an avatar deletes the previous file+row, but only when the previous value was
genuinely a previously-uploaded avatar for that same owner — never when it was an arbitrary
remote URL a user had typed in. `Avatar::idFromUrl()` parses the old column value: if it
matches the `/avatars/{uuid}` shape `Avatar::url` produces, and an `Avatar` row with that id
and the same `owner_type`/`owner_id` still exists, its file is deleted from disk and the row
is deleted (not soft) before the target's column is already pointing at the new one. A
remote URL that happens to end in something uuid-shaped still won't match unless it also
has an `Avatar` row recorded for this exact owner, since `idFromUrl` alone isn't enough —
`AvatarService::deleteIfOwnedBy` re-checks ownership before touching anything.

`AvatarService::cleanupReplaced` covers the other direction, too: whenever a user or admin
overwrites `users.avatar_url`/`rooms.icon_url` with a hand-typed remote URL, or clears it to
null, the previous `Avatar` row and file are removed the same way, provided the previous
value was genuinely a previously-uploaded avatar owned by that same target — an arbitrary
remote URL being replaced by another arbitrary remote URL is still left alone, since there
was never an `Avatar` row to clean up. `Web\SettingsController::update` calls it for
`users.avatar_url`, `RoomService::update` for `rooms.icon_url`; `upload()` itself calls the
same method rather than duplicating the check. Re-submitting the exact URL already in the
column is a no-op (`cleanupReplaced` short-circuits when old and new values are identical).

Deleting a room has no `Avatar` row to overwrite, so the same ownership-checked path doesn't
apply — `RoomService::delete` instead calls `AvatarService::deleteAllFor('room', $room->id)`,
which removes every `Avatar` row+file recorded for that room outright, since `owner_type`/
`owner_id` are loose strings with no FK cascade to rely on. A conversation's icon has no
deletion path today (conversations aren't deletable), so it has no equivalent sweep.

## Tests

| | |
| --- | --- |
| `tests/Feature/Uploads/AvatarUploadTest.php` | authorization per purpose (self-only, `ManageRoom`, participancy — each with a rejection case), mime/size rejection, cleanup on replacing a previously-uploaded avatar vs. leaving an arbitrary remote URL alone, serving requires authentication, cleanup when a user/room settings update overwrites or clears an uploaded avatar with a hand-typed URL (no-op when unchanged, ownership-guarded), cleanup of a room's `Avatar` rows+files on room deletion |
| `resources/js/services/imageCompression.test.ts` | `cropAndExportAvatar`'s canvas export (crop rectangle, square capped at 512px, webp output, error paths) |
| `resources/js/components/ui/AvatarUploadControl.test.tsx` | mime rejection before the crop modal opens, the crop-confirm-upload happy path, an upload failure surfaced inline, the disabled trigger |
