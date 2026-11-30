<?php

// Web Push (VAPID) configuration. `enabled` is derived, not its own env
// var — push is "configured" exactly when both VAPID key env vars are
// present; everything downstream (the subscription API, the UI's device
// section, SendPushNotification) fails soft off this one flag rather than
// each re-deriving it. Generate a keypair with `php artisan push:vapid-keys`.
return [
    'vapid_public_key'  => env('VAPID_PUBLIC_KEY'),
    'vapid_private_key' => env('VAPID_PRIVATE_KEY'),
    'vapid_subject'     => env('VAPID_SUBJECT', 'mailto:admin@example.com'),

    'enabled' => filled(env('VAPID_PUBLIC_KEY')) && filled(env('VAPID_PRIVATE_KEY')),
];
