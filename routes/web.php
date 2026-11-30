<?php

use App\Http\Controllers\Web\AttachmentController;
use App\Http\Controllers\Web\AuthController;
use App\Http\Controllers\Web\AvatarController;
use App\Http\Controllers\Web\AuthentikController;
use App\Http\Controllers\Web\ChannelController;
use App\Http\Controllers\Web\ConversationController;
use App\Http\Controllers\Web\EmailVerificationController;
use App\Http\Controllers\Web\GifFavoriteController;
use App\Http\Controllers\Web\InviteController;
use App\Http\Controllers\Web\MessageController;
use App\Http\Controllers\Web\PasswordResetController;
use App\Http\Controllers\Web\RoomController;
use App\Http\Controllers\Web\SettingsController;
use App\Http\Middleware\EnsureEmailIsVerifiedIfRequired;
use Illuminate\Support\Facades\Route;

// ─── Guest ────────────────────────────────────────────────────────────────
Route::middleware('guest')->group(function () {
    Route::get('/login',     [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login',    [AuthController::class, 'login'])->middleware('throttle:5,1');
    Route::get('/register',  [AuthController::class, 'showRegister'])->name('register');
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:3,1');

    Route::get('/forgot-password',  [PasswordResetController::class, 'showForgot'])->name('password.request');
    Route::post('/forgot-password', [PasswordResetController::class, 'sendLink'])->middleware('throttle:5,1');
    Route::get('/reset-password/{token}', [PasswordResetController::class, 'showReset'])->name('password.reset');
    Route::post('/reset-password',  [PasswordResetController::class, 'reset'])->middleware('throttle:5,1')->name('password.update');

    // Authentik/OAuth — always registered, gated per-request inside
    // AuthentikController (config('services.authentik.enabled')) rather
    // than here, so toggling it needs no route-cache/boot concern.
    Route::get('/auth/authentik/redirect', [AuthentikController::class, 'redirect'])->name('authentik.redirect');
    Route::get('/auth/authentik/callback', [AuthentikController::class, 'callback'])
        ->middleware('throttle:10,1')->name('authentik.callback');

    // The "an OAuth identity matched an existing password account" manual
    // link step — see AuthentikLoginService's docblock for why this exists
    // instead of auto-linking on email match.
    Route::get('/auth/link-account',  [AuthentikController::class, 'showLinkAccount']);
    Route::post('/auth/link-account', [AuthentikController::class, 'linkAccount'])->middleware('throttle:10,1');
});

// ─── Invite acceptance (guest or authenticated) ────────────────────────────
Route::get('/invite/{token}', [InviteController::class, 'show']);

// ─── Email verification (authenticated, always registered — see
// EnsureEmailIsVerifiedIfRequired for why these must not 404 regardless of
// config('verification.enabled')) ───────────────────────────────────────
Route::middleware('auth')->group(function () {
    Route::get('/email/verify', [EmailVerificationController::class, 'notice'])->name('verification.notice');
    Route::get('/email/verify/{id}/{hash}', [EmailVerificationController::class, 'verify'])
        ->middleware(['signed', 'throttle:6,1'])->name('verification.verify');
    Route::post('/email/resend', [EmailVerificationController::class, 'resend'])
        ->middleware('throttle:6,1')->name('verification.send');

    // An unverified user stuck on the verify-email notice must still be
    // able to log out — kept out of the 'verified'-gated group below.
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
});

// ─── Authenticated ────────────────────────────────────────────────────────
Route::middleware(['auth', EnsureEmailIsVerifiedIfRequired::class])->group(function () {
    Route::get('/', [ConversationController::class, 'index'])->name('home');

    Route::get('/rooms/create', [RoomController::class, 'create']);
    Route::post('/rooms',       [RoomController::class, 'store']);
    Route::get('/rooms/{room}', [RoomController::class, 'show']);
    Route::get('/join/{code}', [RoomController::class, 'join']);

    Route::get('/channels/{channel}',           [ChannelController::class, 'show']);
    Route::get('/conversations/{conversation}', [ConversationController::class, 'show']);
    Route::get('/messages/{listedMessage}',     [MessageController::class, 'show']);
    Route::get('/attachments/{attachment}',     [AttachmentController::class, 'show'])->name('attachments.show');
    Route::get('/gif-favorites/{favorite}',     [GifFavoriteController::class, 'show'])->name('gif-favorites.show');
    Route::get('/avatars/{avatar}',             [AvatarController::class, 'show'])->name('avatars.show');

    Route::get('/settings',   [SettingsController::class, 'show']);
    Route::patch('/settings', [SettingsController::class, 'update']);
    Route::put('/settings/password', [SettingsController::class, 'updatePassword'])->middleware('throttle:5,1');
});
