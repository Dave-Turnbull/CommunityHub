<?php

namespace App\Http\Controllers\Web;

use App\Events\UserProfileUpdated;
use App\Http\Controllers\Controller;
use App\Models\InstanceSetting;
use App\Models\Role;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class SettingsController extends Controller
{
    public function show(Request $request): Response
    {
        return Inertia::render('Settings/Index', [
            'user' => $request->user(),
            // Drives whether the Roles tab renders at all — see
            // docs/roles-and-permissions.md's "Global (instance-wide) roles".
            'can_manage_global_roles' => Gate::allows('create', [Role::class, null]),
            // Drives whether the Server tab (signup-path toggles) renders —
            // see InstanceSettingPolicy. Happens to be the same underlying
            // ManageRoles-at-global-tier check as can_manage_global_roles
            // today, but kept as its own prop since the two tabs are
            // conceptually separate capabilities.
            'can_manage_instance_settings' => Gate::allows('manage', InstanceSetting::class),
            'has_password' => $request->user()->password !== null,
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'display_name' => ['sometimes', 'string', 'max:32'],
            'bio'           => ['nullable', 'string', 'max:190'],
            'avatar_url'    => ['nullable', 'url'],
        ]);

        $user = $request->user();
        $profileChanged = (array_key_exists('display_name', $validated) && $validated['display_name'] !== $user->display_name)
            || (array_key_exists('avatar_url', $validated) && $validated['avatar_url'] !== $user->avatar_url);

        $user->update($validated);

        if ($profileChanged) {
            broadcast(new UserProfileUpdated($user->id, $user->display_name, $user->avatar_url))->toOthers();
        }

        return back()->with('success', 'Settings saved.');
    }

    public function updatePassword(Request $request): RedirectResponse
    {
        if ($request->user()->password === null) {
            return back()->withErrors([
                'current_password' => 'Your account has no password yet. Use "Forgot password?" on the login page to set one.',
            ]);
        }

        $validated = $request->validate([
            'current_password' => ['required', 'current_password'],
            'password'         => ['required', 'min:8', 'confirmed'],
        ]);

        $request->user()->forceFill([
            'password'       => $validated['password'],
            'remember_token' => Str::random(60),
        ])->save();

        return back()->with('success', 'Password updated.');
    }
}
