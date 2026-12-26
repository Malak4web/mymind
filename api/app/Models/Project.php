<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Project extends Model
{
    use SoftDeletes;

    public const DEFAULT_MODULES = ['ai_context', 'tasks', 'knowledge', 'resources', 'access'];

    protected $fillable = [
        'user_id',
        'name',
        'description',
        'ai_brief',
        'statuses',
        'completed_status',
        'separators',
        'column_orders',
        'modules',
        'resources',
        'accent_color',
        'icon',
        'last_activity_at',
        'is_deleted',
        'category_id',
    ];

    protected $casts = [
        'statuses' => 'array',
        'separators' => 'array',
        'column_orders' => 'array',
        'modules' => 'array',
        'resources' => 'array',
        'last_activity_at' => 'datetime',
        'is_deleted' => 'boolean',
    ];

    protected static function booted()
    {
        static::creating(function ($project) {
            if (empty($project->statuses)) {
                $project->statuses = ['بانتظار البدء', 'قيد العمل', 'تحت المراجعة', 'مكتمل'];
            }
            if (empty($project->completed_status)) {
                $project->completed_status = 'مكتمل';
            }
            if (empty($project->separators)) {
                $project->separators = [];
            }
            if (empty($project->column_orders)) {
                $project->column_orders = [];
            }
            if (empty($project->modules)) {
                $project->modules = self::DEFAULT_MODULES;
            }
            if (empty($project->resources)) {
                $project->resources = [];
            }
            if (empty($project->last_activity_at)) {
                $project->last_activity_at = now();
            }
            if (empty($project->user_id) && auth()->check()) {
                $project->user_id = auth()->id();
            }
        });
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }

    public function customFields(): HasMany
    {
        return $this->hasMany(CustomFieldDefinition::class);
    }

    public function users(): \Illuminate\Database\Eloquent\Relations\BelongsToMany
    {
        return $this->belongsToMany(User::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(ProjectCategory::class, 'category_id');
    }

    public function folders(): HasMany
    {
        return $this->hasMany(Folder::class);
    }

    public function notes(): HasMany
    {
        return $this->hasMany(Note::class);
    }

    public function socialAccounts(): HasMany
    {
        return $this->hasMany(SocialAccount::class);
    }

    public function accessCredentials(): HasMany
    {
        return $this->hasMany(AccessCredential::class);
    }
}
