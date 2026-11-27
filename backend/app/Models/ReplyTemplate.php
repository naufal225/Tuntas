<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Unguarded;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Unguarded]
class ReplyTemplate extends Model
{
    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }
}
