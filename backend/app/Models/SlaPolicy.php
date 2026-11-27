<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Unguarded;
use Illuminate\Database\Eloquent\Model;

#[Unguarded]
class SlaPolicy extends Model
{
    protected function casts(): array
    {
        return ['escalation' => 'array'];
    }
}
