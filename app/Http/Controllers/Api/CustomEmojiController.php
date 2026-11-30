<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CustomEmoji;
use App\Models\Room;
use App\Services\CustomEmojiService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class CustomEmojiController extends Controller
{
    public function store(Request $request, Room $room, CustomEmojiService $service): JsonResponse
    {
        Gate::authorize('create', [CustomEmoji::class, $room]);

        $validated = $request->validate([
            'name' => [
                'required', 'string', 'max:32', 'regex:/^[a-z0-9_]+$/',
                Rule::unique('custom_emojis', 'name')->where('room_id', $room->id),
            ],
            'image_url' => ['required', 'string', 'max:2048', 'url', 'regex:/^https?:\/\//i'],
        ]);

        $emoji = $service->store($request->user(), $room, $validated);

        return response()->json($emoji, 201);
    }

    public function destroy(Request $request, Room $room, CustomEmoji $emoji, CustomEmojiService $service): JsonResponse
    {
        abort_unless($emoji->room_id === $room->id, 404);

        Gate::authorize('delete', $emoji);

        $service->destroy($request->user(), $emoji);

        return response()->json(['deleted' => true]);
    }
}
