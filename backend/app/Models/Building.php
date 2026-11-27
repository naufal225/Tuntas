<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Unguarded;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Unguarded]
class Building extends Model
{
    protected function casts(): array
    {
        return ['lat' => 'float', 'lng' => 'float'];
    }

    public function floors(): HasMany
    {
        return $this->hasMany(Floor::class)->orderBy('level');
    }

    public function rooms(): HasMany
    {
        return $this->hasMany(Room::class);
    }

    public function reports(): HasMany
    {
        return $this->hasMany(Report::class);
    }
}
