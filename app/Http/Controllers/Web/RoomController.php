<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Models\Channel;
use App\Models\Role;
use App\Models\Room;
use App\Support\ChannelTypes\ChannelTypeRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class RoomController extends Controller
{
    /** Redirect straight to the room's first text-capable channel. */
    public function show(Request $request, Room $room): RedirectResponse
    {
        $user = $request->user();
        abort_unless($room->hasMember($user->id), 403);

        $first = $room->firstVisibleTextChannelFor($user);

        return $first
            ? redirect("/channels/{$first->id}")
            : redirect('/');
    }

    public function create(Request $request): Response
    {
        Gate::authorize('create', Room::class);

        return Inertia::render('Rooms/Create');
    }

    public function store(Request $request): RedirectResponse|JsonResponse
    {
        Gate::authorize('create', Room::class);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
        ]);

        $room = Room::create([
            ...$validated,
            'owner_id' => $request->user()->id,
        ]);

        $room->snapshotPermissionCeiling($request->user());
        Role::seedDefaultsForRoom($room);
        $room->addMember($request->user(), asOwner: true);

        // Every new room gets a #general text channel and a default voice channel
        $channel = Channel::create([
            'room_id'  => $room->id,
            'name'     => 'general',
            'type'     => 'text',
            'position' => 0,
            'settings' => ChannelTypeRegistry::for('text')?->defaultSettings() ?? [],
        ]);

        Channel::create([
            'room_id'  => $room->id,
            'name'     => 'Voice Chat',
            'type'     => 'voice',
            'position' => 1,
            'settings' => ChannelTypeRegistry::for('voice')?->defaultSettings() ?? [],
        ]);

        $redirect = "/channels/{$channel->id}";

        // Rooms/Create.tsx needs the new room's id before it can upload a
        // deferred-cropped icon (no room id exists until this request
        // completes) — a JSON request gets that id instead of following
        // the normal Inertia redirect itself.
        if ($request->wantsJson()) {
            return response()->json(['room_id' => $room->id, 'redirect' => $redirect]);
        }

        return redirect($redirect);
    }

    public function join(Request $request, string $code): RedirectResponse
    {
        $room = Room::where('invite_code', $code)->firstOrFail();

        $room->addMember($request->user());

        $first = $room->firstVisibleTextChannelFor($request->user());

        return redirect($first ? "/channels/{$first->id}" : '/');
    }
}
