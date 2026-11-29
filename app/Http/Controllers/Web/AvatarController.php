<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Models\Avatar;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AvatarController extends Controller
{
    /**
     * Serves an avatar's bytes to any authenticated user — see
     * docs/avatars.md. Unlike an attachment, an avatar is as visible as the
     * user/room/conversation it belongs to is to begin with, so there's no
     * per-avatar ownership/membership check here; the route only sits
     * behind the same 'auth' group every other authenticated page does.
     */
    public function show(Avatar $avatar): StreamedResponse
    {
        $response = Storage::disk('local')->response($avatar->path, null, [
            'Content-Disposition' => 'inline',
        ]);
        $response->headers->set('X-Content-Type-Options', 'nosniff');

        return $response;
    }
}
