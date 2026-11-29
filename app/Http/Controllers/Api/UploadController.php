<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AttachmentUploadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UploadController extends Controller
{
    /**
     * Stored on the private `local` disk, never the publicly-servable
     * `public` one — an attachment is only reachable through
     * Web\AttachmentController's authorized route (see CLAUDE.md's
     * "Attachment visibility" convention), not a direct file URL.
     */
    public function store(Request $request, AttachmentUploadService $uploads): JsonResponse
    {
        $request->validate([
            'file' => [
                'required',
                'file',
                'max:' . config('uploads.max_size_kb'),
                'mimes:' . implode(',', config('uploads.allowed_mimes')),
            ],
        ]);

        $attachment = $uploads->storeUploadedFile($request->file('file'), $request->user());

        return response()->json($attachment, 201);
    }
}
