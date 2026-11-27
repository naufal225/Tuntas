<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Unguarded;
use Illuminate\Database\Eloquent\Model;

#[Unguarded]
class Insight extends Model
{
    protected function casts(): array
    {
        return ['input' => 'array', 'findings' => 'array', 'digest' => 'array', 'period_start' => 'date', 'period_end' => 'date'];
    }
}
