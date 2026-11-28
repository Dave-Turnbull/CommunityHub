<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Room;
use App\Models\RoomNotificationDefault;
use App\Services\NotificationSettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class RoomNotificationDefaultController extends Controller
{
    public function __construct(private readonly NotificationSettingsService $settings) {}

    public function index(Room $room): JsonResponse
    {
        Gate::authorize('manageNotificationDefaults', $room);

        return response()->json($this->settings->roomDefaults($room));
    }

    public function update(Request $request, Room $room): JsonResponse
    {
        Gate::authorize('manageNotificationDefaults', $room);

        $validated = $request->validate([
            'category' => ['required', 'in:'.implode(',', RoomNotificationDefault::CATEGORIES)],
            'email'    => ['required', 'boolean'],
            'in_app'   => ['required', 'boolean'],
        ]);

        return response()->json($this->settings->updateRoomDefault(
            $room,
            $validated['category'],
            $validated['email'],
            $validated['in_app'],
        ));
    }

    public function destroy(Room $room, string $category): JsonResponse
    {
        Gate::authorize('manageNotificationDefaults', $room);

        return response()->json($this->settings->deleteRoomDefault($room, $category));
    }
}
