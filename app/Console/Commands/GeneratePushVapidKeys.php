<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Minishlink\WebPush\VAPID;

/**
 * Mints a VAPID keypair for web push, so ops can generate one without
 * external tooling. Set the printed values as VAPID_PUBLIC_KEY/
 * VAPID_PRIVATE_KEY — config('push.enabled') flips on once both are set. See
 * docs/notifications.md's "Push delivery".
 */
class GeneratePushVapidKeys extends Command
{
    protected $signature = 'push:vapid-keys';

    protected $description = 'Generate a VAPID keypair for web push notifications';

    public function handle(): int
    {
        $keys = VAPID::createVapidKeys();

        $this->line('VAPID_PUBLIC_KEY='.$keys['publicKey']);
        $this->line('VAPID_PRIVATE_KEY='.$keys['privateKey']);

        return self::SUCCESS;
    }
}
