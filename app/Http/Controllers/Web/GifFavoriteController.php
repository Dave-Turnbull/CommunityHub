<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Models\GifFavorite;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The one place a GIF favorite's bytes are ever served from — mirrors
 * Web\AttachmentController. Gated by GifFavoritePolicy, which (unlike an
 * attachment) allows any authenticated user, matching the avatar serving
 * approach — see docs/gif-picker.md.
 */
class GifFavoriteController extends Controller
{
    public function show(GifFavorite $favorite): StreamedResponse
    {
        Gate::authorize('view', $favorite);

        $response = Storage::disk('local')->response($favorite->path);
        $response->headers->set('X-Content-Type-Options', 'nosniff');

        return $response;
    }
}
