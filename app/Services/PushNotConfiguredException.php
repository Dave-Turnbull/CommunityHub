<?php

namespace App\Services;

/** Thrown by PushSubscriptionService when VAPID keys aren't configured (config/push.php). Translated to a 503 by PushSubscriptionController. */
class PushNotConfiguredException extends \RuntimeException
{
}
