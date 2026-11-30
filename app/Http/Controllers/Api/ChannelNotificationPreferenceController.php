<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Channel;
use App\Models\ChannelNotificationPreference;
use App\Services\ChannelNotificationPreferenceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChannelNotificationPreferenceController extends Controller
{
    public function __construct(private readonly ChannelNotificationPreferenceService $preferences) {}

    public function index(Request $request, Channel $channel): JsonResponse
    {
        return response()->json($this->preferences->list($request->user(), $channel));
    }

    public function update(Request $request, Channel $channel): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'in:'.implode(',', ChannelNotificationPreference::CATEGORIES)],
            'email'    => ['nullable', 'boolean'],
            'in_app'   => ['nullable', 'boolean'],
            'push'     => ['nullable', 'boolean'],
        ]);

        $preference = $this->preferences->update(
            $request->user(),
            $channel,
            $validated['category'],
            $validated['email'] ?? null,
            $validated['in_app'] ?? null,
            $validated['push'] ?? null,
        );

        return response()->json($preference ?? ['category' => $validated['category'], 'email' => null, 'in_app' => null, 'push' => null]);
    }
}
