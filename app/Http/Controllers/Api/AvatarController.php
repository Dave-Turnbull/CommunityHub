<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AvatarService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AvatarController extends Controller
{
    public function __construct(private readonly AvatarService $avatars) {}

    /**
     * The one upload endpoint for user/room/conversation avatars — see
     * docs/avatars.md. Authorization per purpose happens inside
     * AvatarService::upload, not here; this only validates the request
     * shape (mime/size — the dimension check is server-side too, inside the
     * service, since it needs the decoded file).
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'purpose'   => ['required', Rule::in(['user', 'room', 'conversation'])],
            'target_id' => ['required', 'uuid'],
            'file'      => ['required', 'file', 'max:2048', 'mimes:jpeg,png,webp,gif'],
        ]);

        $avatar = $this->avatars->upload(
            $request->user(),
            $validated['purpose'],
            $validated['target_id'],
            $request->file('file'),
        );

        return response()->json(['url' => $avatar->url], 201);
    }
}
