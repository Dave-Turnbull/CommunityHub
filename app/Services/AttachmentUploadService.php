<?php

namespace App\Services;

use App\Models\Attachment;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The one place an Attachment row + its bytes on the private `local` disk
 * come into existence before being attached to a message — shared by
 * Api\UploadController (a user-picked file) and Api\GifController (a GIF
 * fetched server-side on the user's behalf), so neither duplicates the
 * other's storage/row-creation logic.
 */
class AttachmentUploadService
{
    /** Stores a user-uploaded file exactly as UploadController did before this was extracted. */
    public function storeUploadedFile(UploadedFile $file, User $uploader): Attachment
    {
        $path = $file->store('uploads', 'local');

        [$width, $height] = str_starts_with($file->getMimeType(), 'image/')
            ? (getimagesize($file->getRealPath()) ?: [null, null])
            : [null, null];

        return Attachment::create([
            'path'        => $path,
            'uploader_id' => $uploader->id,
            'filename'    => $file->getClientOriginalName(),
            'mime_type'   => $file->getMimeType(),
            'size_bytes'  => $file->getSize(),
            'width'       => $width,
            'height'      => $height,
        ]);
    }

    /**
     * Stores raw bytes fetched server-side (the GIF-send path — there is no
     * UploadedFile, just a byte string and a content-type from the
     * provider's own CDN response).
     */
    public function storeContents(string $contents, string $filename, string $mimeType, User $uploader): Attachment
    {
        $extension = match (true) {
            str_contains($mimeType, 'gif') => 'gif',
            str_contains($mimeType, 'webp') => 'webp',
            str_contains($mimeType, 'mp4') => 'mp4',
            str_contains($mimeType, 'webm') => 'webm',
            default => 'gif',
        };

        $path = 'uploads/' . Str::random(40) . '.' . $extension;
        Storage::disk('local')->put($path, $contents);

        [$width, $height] = str_starts_with($mimeType, 'image/')
            ? (@getimagesizefromstring($contents) ?: [null, null])
            : [null, null];

        return Attachment::create([
            'path'        => $path,
            'uploader_id' => $uploader->id,
            'filename'    => $filename,
            'mime_type'   => $mimeType,
            'size_bytes'  => strlen($contents),
            'width'       => $width,
            'height'      => $height,
        ]);
    }
}
