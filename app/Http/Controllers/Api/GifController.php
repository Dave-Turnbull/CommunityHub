<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\UserFacingException;
use App\Http\Controllers\Controller;
use App\Services\AttachmentUploadService;
use App\Services\GifSearchService;
use App\Services\ProviderUnavailableException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Thin HTTP translator over GifSearchService — see docs/gif-picker.md and
 * docs/service-layer.md's "Controllers are thin HTTP-to-Service
 * translators" convention.
 */
class GifController extends Controller
{
    public function __construct(private GifSearchService $gifs)
    {
    }

    public function providers(): JsonResponse
    {
        return response()->json($this->gifs->listProviders());
    }

    public function search(Request $request, string $provider): JsonResponse
    {
        $validated = $request->validate([
            'q'      => ['required', 'string', 'max:200'],
            'cursor' => ['nullable', 'string'],
        ]);

        return $this->respond(fn () => $this->gifs->search($provider, $validated['q'], 24, $validated['cursor'] ?? null));
    }

    public function trending(Request $request, string $provider): JsonResponse
    {
        $validated = $request->validate([
            'cursor' => ['nullable', 'string'],
        ]);

        return $this->respond(fn () => $this->gifs->trending($provider, 24, $validated['cursor'] ?? null));
    }

    public function send(Request $request, string $provider, AttachmentUploadService $uploads): JsonResponse
    {
        $validated = $request->validate([
            'url'   => ['required', 'string', 'url'],
            'title' => ['nullable', 'string', 'max:255'],
        ]);

        try {
            $fetched = $this->gifs->fetchForSend($provider, $validated['url'], config('uploads.max_size_kb') * 1024);
        } catch (ProviderUnavailableException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        } catch (UserFacingException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $mimeType = $fetched['mime_type'] ?? 'image/gif';
        $filename = ($validated['title'] ?? 'gif') . '.' . (str_contains($mimeType, 'mp4') ? 'mp4' : (str_contains($mimeType, 'webm') ? 'webm' : 'gif'));

        $attachment = $uploads->storeContents($fetched['contents'], $filename, $mimeType, $request->user());

        return response()->json($attachment, 201);
    }

    private function respond(callable $call): JsonResponse
    {
        try {
            return response()->json($call()->toArray());
        } catch (ProviderUnavailableException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }
    }
}
