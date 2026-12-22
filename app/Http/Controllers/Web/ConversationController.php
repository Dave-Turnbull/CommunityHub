<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Models\Conversation;
use App\Services\ReadMarkerService;
use App\Services\TextMessageService;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class ConversationController extends Controller
{
    /** Home page — the DM hub. */
    public function index(): Response
    {
        return Inertia::render('DM/Index');
    }

    public function show(Request $request, Conversation $conversation, ReadMarkerService $readMarkers): Response
    {
        $user = $request->user();

        abort_unless($conversation->hasParticipant($user->id), 403);

        $conversation->load('participants.user:id,username,display_name,avatar_url,status');

        $readMarkers->markConversationRead($conversation, $user);

        // See ChannelController::show's matching attribute.
        $conversation->setAttribute('can_send_images', $conversation->hasCapability('text.send_images'));

        // A "go to message" direct link redirects here with ?message= — see
        // ChannelController::show for the matching Channel-side comment.
        $highlightMessageId = $request->query('message');

        return Inertia::render('DM/Show', [
            'conversation' => $conversation,
            'capabilities' => $conversation->grantedCapabilities(),
            // Same service the client pages with — see ChannelController::show.
            'messages'     => TextMessageService::for($conversation)->list($user, around: $highlightMessageId),
            'highlight_message_id' => $highlightMessageId,
        ]);
    }
}
