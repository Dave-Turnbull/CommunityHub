<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Services\RoomNotificationDefaultsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RoomNotificationDefaultController extends Controller
{
    public function __construct(private readonly RoomNotificationDefaultsService $defaults) {}

    public function index(Request $request, Room $room): JsonResponse
    {
        return response()->json($this->defaults->list($request->user(), $room));
    }

    public function update(Request $request, Room $room): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'in:'.implode(',', RoomNotificationDefault::CATEGORIES)],
            'email'    => ['nullable', 'boolean'],
            'in_app'   => ['nullable', 'boolean'],
            'push'     => ['nullable', 'boolean'],
        ]);

        $default = $this->defaults->update(
            $request->user(),
            $room,
            $validated['category'],
            $validated['email'] ?? null,
            $validated['in_app'] ?? null,
            $validated['push'] ?? null,
        );

        return response()->json($default ?? ['category' => $validated['category'], 'email' => null, 'in_app' => null, 'push' => null]);
    }
}
