<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Channel;
use App\Models\ChannelNotificationSetting;
use App\Services\NotificationSettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ChannelNotificationSettingController extends Controller
{
    public function __construct(private readonly NotificationSettingsService $settings) {}

    public function index(Request $request, Channel $channel): JsonResponse
    {
        return response()->json($this->settings->channelSettings($channel, $request->user()));
    }

    public function update(Request $request, Channel $channel): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'in:'.implode(',', ChannelNotificationSetting::CATEGORIES)],
            'email'    => ['required', 'boolean'],
            'in_app'   => ['required', 'boolean'],
        ]);

        return response()->json($this->settings->updateChannelSetting(
            $channel,
            $request->user(),
            $validated['category'],
            $validated['email'],
            $validated['in_app'],
        ));
    }

    public function destroy(Request $request, Channel $channel, string $category): JsonResponse
    {
        return response()->json($this->settings->deleteChannelSetting($channel, $request->user(), $category));
    }
}
