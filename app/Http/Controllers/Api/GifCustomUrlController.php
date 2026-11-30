<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\UserFacingException;
use App\Http\Controllers\Controller;
use App\Models\GifCustomUrl;
use App\Services\GifCustomUrlService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Thin HTTP translator over GifCustomUrlService — see docs/gif-picker.md.
 * No server-side fetching happens here; the browser renders each saved URL
 * directly.
 */
class GifCustomUrlController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json(
            GifCustomUrl::where('user_id', $request->user()->id)->orderBy('position')->get()
        );
    }

    public function store(Request $request, GifCustomUrlService $service): JsonResponse
    {
        $validated = $request->validate([
            'url' => ['required', 'string', 'max:2048', 'url', 'regex:/^https?:\/\//i'],
        ]);

        try {
            $entry = $service->add($request->user(), $validated['url']);
        } catch (UserFacingException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($entry, 201);
    }

    public function destroy(Request $request, GifCustomUrl $gifCustomUrl, GifCustomUrlService $service): JsonResponse
    {
        $service->remove($request->user(), $gifCustomUrl);

        return response()->json(null, 204);
    }
}
