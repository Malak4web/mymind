<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AccessCredential extends Model
{
    use HasFactory;

    public const CATEGORIES = [
        'website',
        'hosting',
        'email',
        'social',
        'database',
        'api',
        'domain',
        'other',
    ];

    protected $fillable = [
        'user_id',
        'project_id',
        'title',
        'category',
        'url',
        'username',
        'email',
        'password',
        'notes',
        'is_pinned',
        'sort_order',
    ];

    protected $casts = [
        'user_id' => 'integer',
        'project_id' => 'integer',
        'password' => 'encrypted',
        'is_pinned' => 'boolean',
        'sort_order' => 'integer',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
