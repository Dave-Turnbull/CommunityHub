<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\UserFacingException;
use App\Http\Controllers\Controller;
use App\Models\GifFavorite;
use App\Services\AttachmentUploadService;
use App\Services\GifFavoriteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

/**
 * Thin HTTP translator over GifFavoriteService — see docs/gif-picker.md and
 * docs/service-layer.md's "Controllers are thin HTTP-to-Service
 * translators" convention.
 */
class GifFavoriteController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json(
            GifFavorite::where('user_id', $request->user()->id)->latest()->get()
        );
    }

    public function store(Request $request, GifFavoriteService $favorites): JsonResponse
    {
        $validated = $request->validate([
            'source_url' => ['required', 'string', 'max:2048'],
            'provider'   => ['nullable', 'string', 'max:50'],
            'title'      => ['nullable', 'string', 'max:255'],
        ]);

        try {
            $favorite = $favorites->add(
                $request->user(),
                $validated['source_url'],
                $validated['provider'] ?? null,
                $validated['title'] ?? null,
            );
        } catch (UserFacingException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($favorite, 201);
    }

    public function destroy(Request $request, GifFavorite $favorite, GifFavoriteService $favorites): JsonResponse
    {
        $favorites->remove($request->user(), $favorite);

        return response()->json(null, 204);
    }

    /**
     * Copies a stored favorite's bytes into a fresh Attachment via the
     * shared AttachmentUploadService — this works even if the favorite's
     * original source_url is dead, since the favorite already holds its own
     * permanent copy. Owner-only, same as remove().
     */
    public function send(Request $request, GifFavorite $favorite, AttachmentUploadService $uploads): JsonResponse
    {
        abort_unless($favorite->user_id === $request->user()->id, 403);

        $contents = Storage::disk('local')->get($favorite->path);
        $extension = strtolower(pathinfo($favorite->path, PATHINFO_EXTENSION)) ?: 'gif';
        $filename = ($favorite->title ?: 'gif') . '.' . $extension;

        $attachment = $uploads->storeContents($contents, $filename, $favorite->mime_type, $request->user());

        return response()->json($attachment, 201);
    }
}
