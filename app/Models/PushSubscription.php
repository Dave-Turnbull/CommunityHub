<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PushSubscription extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = ['user_id', 'endpoint', 'p256dh', 'auth', 'content_encoding'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
