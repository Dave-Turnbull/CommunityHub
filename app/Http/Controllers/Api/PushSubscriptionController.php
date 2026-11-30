<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PushNotConfiguredException;
use App\Services\PushSubscriptionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PushSubscriptionController extends Controller
{
    public function __construct(private readonly PushSubscriptionService $pushSubscriptions) {}

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'endpoint'          => ['required', 'string'],
            'keys.p256dh'       => ['required', 'string'],
            'keys.auth'         => ['required', 'string'],
            'content_encoding'  => ['nullable', 'string'],
        ]);

        try {
            $subscription = $this->pushSubscriptions->subscribe(
                $request->user(),
                $validated['endpoint'],
                $validated['keys']['p256dh'],
                $validated['keys']['auth'],
                $validated['content_encoding'] ?? null,
            );
        } catch (PushNotConfiguredException) {
            return response()->json(['message' => 'Push notifications are not configured on this server.'], 503);
        }

        return response()->json($subscription, 201);
    }

    public function destroy(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'endpoint' => ['required', 'string'],
        ]);

        $this->pushSubscriptions->unsubscribe($request->user(), $validated['endpoint']);

        return response()->json(['message' => 'ok']);
    }
}
