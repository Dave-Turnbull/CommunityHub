<?php

namespace App\Services;

use App\Models\Avatar;
use App\Models\Conversation;
use App\Models\Room;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;

/**
 * Uploads or removes an avatar for a user, room or conversation, pointing
 * the target's avatar_url/icon_url column at the result (or clearing it) —
 * see docs/avatars.md. Authorization lives here, per purpose, as the first
 * act of each public method (see docs/service-layer.md): self-only for a
 * user avatar, RoomPolicy::update (ManageRoom) for a room icon, participancy
 * for a conversation icon.
 */
class AvatarService
{
    private const MAX_DIMENSION = 4096;

    public function upload(User $actor, string $purpose, string $targetId, UploadedFile $file): Avatar
    {
        [$target, $column] = $this->resolveTarget($actor, $purpose, $targetId);

        [$width, $height] = @getimagesize($file->getRealPath()) ?: [null, null];
        abort_if(blank($width) || blank($height), 422, 'Could not read the image.');
        abort_if(max($width, $height) > self::MAX_DIMENSION, 422, 'Image dimensions are too large.');

        $path = $file->store('avatars', 'local');

        $avatar = Avatar::create([
            'owner_type' => $purpose,
            'owner_id'   => $targetId,
            'path'       => $path,
            'mime_type'  => $file->getMimeType(),
        ]);

        $previousId = Avatar::idFromUrl($target->{$column});

        $target->update([$column => $avatar->url]);

        if ($previousId) {
            $this->deleteIfOwnedBy($previousId, $purpose, $targetId);
        }

        return $avatar;
    }

    /**
     * Clears the target's avatar_url/icon_url column and, if the current
     * value is a previously-uploaded avatar owned by this exact target,
     * deletes its file+row too. An arbitrary remote URL is just cleared.
     * Same per-purpose authorization as upload().
     */
    public function remove(User $actor, string $purpose, string $targetId): void
    {
        [$target, $column] = $this->resolveTarget($actor, $purpose, $targetId);

        $previousId = Avatar::idFromUrl($target->{$column});

        $target->update([$column => null]);

        if ($previousId) {
            $this->deleteIfOwnedBy($previousId, $purpose, $targetId);
        }
    }

    /** @return array{0: User|Room|Conversation, 1: string} [target model, column to set] */
    private function resolveTarget(User $actor, string $purpose, string $targetId): array
    {
        return match ($purpose) {
            'user'         => $this->resolveUser($actor, $targetId),
            'room'         => $this->resolveRoom($actor, $targetId),
            'conversation' => $this->resolveConversation($actor, $targetId),
            default        => abort(422, 'Unknown avatar purpose.'),
        };
    }

    private function resolveUser(User $actor, string $targetId): array
    {
        abort_unless($actor->id === $targetId, 403);

        return [$actor, 'avatar_url'];
    }

    private function resolveRoom(User $actor, string $targetId): array
    {
        $room = Room::findOrFail($targetId);

        Gate::forUser($actor)->authorize('update', $room);

        return [$room, 'icon_url'];
    }

    private function resolveConversation(User $actor, string $targetId): array
    {
        $conversation = Conversation::findOrFail($targetId);

        abort_unless($conversation->hasParticipant($actor->id), 403);

        return [$conversation, 'icon_url'];
    }

    /**
     * Only removes the previous file+row when it was genuinely a
     * previously-uploaded avatar for this exact owner — an arbitrary remote
     * URL a user typed in by hand never matches an Avatar row and is left
     * alone.
     */
    private function deleteIfOwnedBy(string $avatarId, string $purpose, string $targetId): void
    {
        $previous = Avatar::where('id', $avatarId)
            ->where('owner_type', $purpose)
            ->where('owner_id', $targetId)
            ->first();

        if (! $previous) {
            return;
        }

        Storage::disk('local')->delete($previous->path);
        $previous->delete();
    }
}
