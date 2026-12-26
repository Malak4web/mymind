<?php

namespace App\Http\Controllers;

use App\Events\DataChanged;
use App\Models\Project;
use App\Models\Task;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class ProjectController extends Controller
{
    private function ensureUserIdColumnExists(): void
    {
        try {
            if (!Schema::hasColumn('projects', 'user_id')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->unsignedBigInteger('user_id')->nullable()->after('id')->index();
                });
                // Backfill existing projects with first member or user 1
                $projects = Project::with('users')->get();
                foreach ($projects as $project) {
                    $firstMemberId = $project->users->first()?->id ?? 1;
                    $project->update(['user_id' => $firstMemberId]);
                }
            }
            if (!Schema::hasColumn('projects', 'completed_status')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->string('completed_status')->nullable()->after('statuses');
                });
            }
            if (!Schema::hasColumn('projects', 'separators')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->json('separators')->nullable()->after('completed_status');
                });
            }
            if (!Schema::hasColumn('projects', 'column_orders')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->json('column_orders')->nullable()->after('separators');
                });
            }
            if (!Schema::hasColumn('projects', 'ai_brief')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->longText('ai_brief')->nullable()->after('description');
                });
            }
            if (!Schema::hasColumn('projects', 'modules')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->json('modules')->nullable()->after('column_orders');
                });
            }
            if (!Schema::hasColumn('projects', 'resources')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->json('resources')->nullable()->after('modules');
                });
            }
            if (!Schema::hasColumn('projects', 'accent_color')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->string('accent_color', 32)->nullable()->after('resources');
                });
            }
            if (!Schema::hasColumn('projects', 'icon')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->string('icon', 32)->nullable()->after('accent_color');
                });
            }
            if (!Schema::hasColumn('projects', 'last_activity_at')) {
                Schema::table('projects', function (Blueprint $table) {
                    $table->timestamp('last_activity_at')->nullable()->after('icon')->index();
                });
            }
        } catch (\Throwable $e) {
            Log::error("Failed to ensure columns in projects: " . $e->getMessage());
        }
    }

    public function index(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $this->ensureUserIdColumnExists();

        // `trashed=1` lists the bin. Without it, only live projects. The bin
        // panel in the sidebar could never populate before this existed.
        $wantsTrashed = $request->boolean('trashed');

        $query = Project::with(['customFields', 'users', 'category']);

        if ($wantsTrashed) {
            $query->onlyTrashed();
        } else {
            $query->where('is_deleted', false);
        }

        // Each user / admin only sees projects that they created or are an assigned member of
        $query->where(function ($q) use ($user) {
            $q->where('user_id', $user->id)
              ->orWhereHas('users', function ($uq) use ($user) {
                  $uq->where('users.id', $user->id);
              });
        });

        $projects = $query->get()->map(function ($p) use ($user) {
            $pData = $p->toArray();
            $pData['member_ids'] = $p->users->pluck('id')->all();
            $pData['category_id'] = $p->category_id;
            $pData['category_name'] = $p->category?->name;
            $pData['is_deleted'] = (bool) $p->is_deleted;
            $pData['completed_status'] = $p->completed_status ?? 'مكتمل';
            $pData['separators'] = $p->separators ?? [];
            $pData['column_orders'] = $p->column_orders ?? [];
            $pData['ai_brief'] = $p->ai_brief ?? '';
            $pData['modules'] = !empty($p->modules) ? $p->modules : Project::DEFAULT_MODULES;
            $pData['resources'] = $p->resources ?? [];
            $pData['accent_color'] = $p->accent_color ?? null;
            $pData['icon'] = $p->icon ?? null;

            // Compute task status counts for this project
            $statusCounts = Task::where('project_id', $p->id)
                ->select('status', DB::raw('count(*) as total'))
                ->groupBy('status')
                ->pluck('total', 'status')
                ->all();
            $pData['task_counts'] = $statusCounts;
            $pData['total_tasks_count'] = (int)array_sum($statusCounts);
            $completedCount = (int)($statusCounts[$pData['completed_status']] ?? 0);
            $pData['open_tasks_count'] = max(0, $pData['total_tasks_count'] - $completedCount);

            // Preview top 3 active tasks + last task update for activity ranking
            $recentOpenTasks = Task::where('project_id', $p->id)
                ->where('status', '!=', $pData['completed_status'])
                ->orderByDesc('updated_at')
                ->limit(3)
                ->get(['id', 'title', 'status', 'priority', 'deadline', 'updated_at'])
                ->toArray();
            $pData['recent_tasks'] = $recentOpenTasks;

            $latestTaskTime = Task::where('project_id', $p->id)->max('updated_at');
            $pData['last_activity_at'] = $p->last_activity_at?->toISOString()
                ?? ($latestTaskTime ? \Carbon\Carbon::parse($latestTaskTime)->toISOString() : $p->updated_at?->toISOString());

            $pData['files_count'] = \App\Models\ProjectFile::where('project_id', $p->id)->count();
            $pData['notes_count'] = \App\Models\Note::where('project_id', $p->id)->count();
            $pData['social_accounts_count'] = \App\Models\SocialAccount::where('user_id', $user->id)
                ->where('project_id', $p->id)
                ->count();
            $pData['access_credentials_count'] = Schema::hasTable('access_credentials')
                ? \App\Models\AccessCredential::where('project_id', $p->id)->count()
                : 0;

            return $pData;
        });

        return response()->json($projects);
    }

    public function store(Request $request)
    {
        $this->assertPermission('manage-projects');
        $this->ensureUserIdColumnExists();

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'ai_brief' => 'nullable|string',
            'project_template_id' => 'nullable|integer',
            'status_source' => 'nullable|string|in:global,custom,empty',
            'custom_statuses' => 'nullable|array',
            'completed_status' => 'nullable|string',
            'separators' => 'nullable|array',
            'column_orders' => 'nullable|array',
            'modules' => 'nullable|array',
            'resources' => 'nullable|array',
            'accent_color' => 'nullable|string|max:32',
            'icon' => 'nullable|string|max:32',
            'category_id' => 'nullable|exists:project_categories,id',
            'member_ids' => 'nullable|array',
            'member_ids.*' => 'integer|exists:users,id'
        ]);

        $this->assertOwnedCategory($request, $validated['category_id'] ?? null);

        $statuses = ['بانتظار البدء', 'قيد العمل', 'تحت المراجعة', 'مكتمل'];
        $customFields = [];

        $template = null;
        if (!empty($validated['project_template_id'])) {
            $template = \App\Models\ProjectTemplate::find($validated['project_template_id']);
        } else {
            $template = \App\Models\ProjectTemplate::where('is_default', true)->first();
        }

        if ($template) {
            if (!empty($template->statuses)) {
                $statuses = $template->statuses;
            }
            if (!empty($template->custom_fields)) {
                $customFields = $template->custom_fields;
            }
        } else {
            if (!empty($validated['status_source'])) {
                if ($validated['status_source'] === 'custom' && !empty($validated['custom_statuses'])) {
                    $statuses = $validated['custom_statuses'];
                } elseif ($validated['status_source'] === 'empty') {
                    $statuses = ['بانتظار البدء'];
                }
            }
        }

        $res = DB::transaction(function () use ($request, $validated, $statuses, $customFields, $template) {
            $project = Project::create([
                'user_id' => $request->user()->id,
                'name' => $validated['name'],
                'description' => $validated['description'] ?? null,
                'ai_brief' => $validated['ai_brief'] ?? null,
                'statuses' => $statuses,
                'completed_status' => $validated['completed_status'] ?? 'مكتمل',
                'separators' => $validated['separators'] ?? [],
                'column_orders' => $validated['column_orders'] ?? [],
                'modules' => !empty($validated['modules']) ? $validated['modules'] : Project::DEFAULT_MODULES,
                'resources' => $validated['resources'] ?? [],
                'accent_color' => $validated['accent_color'] ?? null,
                'icon' => $validated['icon'] ?? null,
                'last_activity_at' => now(),
                'category_id' => $validated['category_id'] ?? null
            ]);

            foreach ($customFields as $cf) {
                if (!empty($cf['name']) && !empty($cf['type'])) {
                    \App\Models\CustomFieldDefinition::create([
                        'project_id' => $project->id,
                        'name' => $cf['name'],
                        'type' => $cf['type'],
                        'active' => true
                    ]);
                }
            }

            // Auto-spawn tasks using task templates linked to project template
            if ($template && !empty($template->task_template_ids)) {
                foreach ($template->task_template_ids as $taskTemplateId) {
                    $taskTemplate = \App\Models\TaskTemplate::find($taskTemplateId);
                    if ($taskTemplate) {
                        $title = $taskTemplate->name;
                        $description = null;
                        $status = $statuses[0];
                        $priority = 'متوسط';
                        $startDate = null;
                        $deadline = null;
                        $attachments = [];
                        $customFieldsValues = [];

                        // Parse the dynamic fields array from custom_fields_values JSON
                        if (!empty($taskTemplate->custom_fields_values) && is_array($taskTemplate->custom_fields_values)) {
                            foreach ($taskTemplate->custom_fields_values as $f) {
                                if (empty($f['type'])) continue;
                                $fName = $f['name'] ?? '';
                                $fVal = $f['value'] ?? '';

                                if ($f['type'] === 'title') {
                                    $title = $fVal;
                                } elseif ($f['type'] === 'description' || $f['type'] === 'textarea') {
                                    $description = $fVal;
                                } elseif ($f['type'] === 'status') {
                                    $status = $fVal;
                                } elseif ($f['type'] === 'priority') {
                                    $priority = $fVal;
                                } elseif ($f['type'] === 'date_start_offset') {
                                    $startDate = now()->addDays(intval($fVal))->toDateString();
                                } elseif ($f['type'] === 'date_due_offset') {
                                    $deadline = now()->addDays(intval($fVal))->toDateString();
                                } elseif ($f['type'] === 'attachment') {
                                    $attachments[] = $fVal;
                                } elseif (in_array($f['type'], ['text', 'number', 'link'])) {
                                    $customFieldsValues[$fName] = $fVal;
                                }
                            }
                        }

                        $task = \App\Models\Task::create([
                            'project_id' => $project->id,
                            'title' => $title,
                            'description' => $description,
                            'status' => $status,
                            'start_date' => $startDate,
                            'deadline' => $deadline,
                            'priority' => $priority
                        ]);

                        foreach ($attachments as $attName) {
                            if (!empty($attName)) {
                                \App\Models\Attachment::create([
                                    'task_id' => $task->id,
                                    'name' => $attName,
                                    'size' => '0 KB',
                                    'path' => 'attachments/placeholder.png'
                                ]);
                            }
                        }

                        foreach ($customFieldsValues as $fieldName => $value) {
                            $cfDef = \App\Models\CustomFieldDefinition::where('project_id', $project->id)
                                ->where('name', $fieldName)
                                ->first();
                            if ($cfDef) {
                                \App\Models\CustomFieldValue::create([
                                    'task_id' => $task->id,
                                    'custom_field_definition_id' => $cfDef->id,
                                    'value' => (string)$value
                                ]);
                            }
                        }
                    }
                }
            }

            $memberIds = $request->has('member_ids') && is_array($request->member_ids)
                ? $request->member_ids
                : [];
            if ($request->user() && !in_array($request->user()->id, $memberIds)) {
                $memberIds[] = $request->user()->id;
            }
            $project->users()->sync($memberIds);

            $pData = $project->load('users')->toArray();
            $pData['member_ids'] = $project->users->pluck('id')->all();

            return response()->json($pData, 201);
        });

        try {
            broadcast(new DataChanged($request->user()->id, 'projects', $res->getData()->id ?? null))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcasting failed in ProjectController@store: ' . $e->getMessage());
        }

        return $res;
    }

    public function show($id)
    {
        $this->ensureUserIdColumnExists();
        $this->authorizedProject($id);

        $project = Project::with(['customFields', 'users'])->where('is_deleted', false)->findOrFail($id);
        $pData = $project->toArray();
        $pData['member_ids'] = $project->users->pluck('id')->all();
        $pData['completed_status'] = $project->completed_status ?? 'مكتمل';
        $pData['separators'] = $project->separators ?? [];
        $pData['column_orders'] = $project->column_orders ?? [];
        return response()->json($pData);
    }

    public function update(Request $request, $id)
    {
        $this->ensureUserIdColumnExists();
        $project = $this->authorizedProject($id);
        $this->assertPermission('manage-projects');
        
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:255',
            'description' => 'nullable|string',
            'ai_brief' => 'nullable|string',
            'statuses' => 'nullable|array',
            'completed_status' => 'nullable|string',
            'separators' => 'nullable|array',
            'column_orders' => 'nullable|array',
            'modules' => 'nullable|array',
            'resources' => 'nullable|array',
            'accent_color' => 'nullable|string|max:32',
            'icon' => 'nullable|string|max:32',
            'category_id' => 'nullable|exists:project_categories,id',
            'member_ids' => 'nullable|array',
            'member_ids.*' => 'integer|exists:users,id'
        ]);

        if (array_key_exists('category_id', $validated)) {
            $this->assertOwnedCategory($request, $validated['category_id']);
        }

        $validated['last_activity_at'] = now();
        $project->update($validated);

        if ($request->has('member_ids') && is_array($request->member_ids)) {
            $project->users()->sync($request->member_ids);
        }

        $pData = $project->load('users')->toArray();
        $pData['member_ids'] = $project->users->pluck('id')->all();
        $pData['completed_status'] = $project->completed_status ?? 'مكتمل';
        $pData['separators'] = $project->separators ?? [];
        $pData['column_orders'] = $project->column_orders ?? [];
        $pData['ai_brief'] = $project->ai_brief ?? '';
        $pData['modules'] = !empty($project->modules) ? $project->modules : Project::DEFAULT_MODULES;
        $pData['resources'] = $project->resources ?? [];
        $pData['accent_color'] = $project->accent_color ?? null;
        $pData['icon'] = $project->icon ?? null;
        $pData['last_activity_at'] = $project->last_activity_at?->toISOString();

        try {
            broadcast(new DataChanged($request->user()->id, 'projects', (int)$id))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcasting failed in ProjectController@update: ' . $e->getMessage());
        }

        return response()->json($pData);
    }

    public function destroy($id)
    {
        $this->ensureUserIdColumnExists();
        $project = $this->authorizedProject($id);
        $this->assertPermission('manage-projects');

        $affectedUserIds = \App\Models\SocialAccount::where('project_id', $project->id)
            ->pluck('user_id')
            ->unique()
            ->all();
        if (!empty($affectedUserIds)) {
            \App\Models\SocialAccount::where('project_id', $project->id)
                ->update(['project_id' => null]);
        }

        $project->update(['is_deleted' => true]);
        $project->delete(); // SoftDeletes call

        try {
            broadcast(new DataChanged(request()->user()->id, 'projects', (int)$id))->toOthers();
            foreach ($affectedUserIds as $uid) {
                broadcast(new DataChanged((int)$uid, 'social_accounts'))->toOthers();
            }
        } catch (\Throwable $e) {
            Log::warning('Broadcasting failed in ProjectController@destroy: ' . $e->getMessage());
        }

        return response()->json(['message' => 'تم نقل المشروع لسلة المهملات']);
    }

    public function restore($id)
    {
        $this->ensureUserIdColumnExists();
        $project = Project::onlyTrashed()->findOrFail($id);
        $this->assertProjectAccess($project);
        $this->assertPermission('manage-projects');

        $project->restore();
        $project->update(['is_deleted' => false]);

        try {
            broadcast(new DataChanged(request()->user()->id, 'projects', (int)$id))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcasting failed in ProjectController@restore: ' . $e->getMessage());
        }

        return response()->json($project);
    }

    public function addStatus(Request $request, $id)
    {
        $this->ensureUserIdColumnExists();
        $project = $this->authorizedProject($id);
        $this->assertPermission('manage-projects');

        $validated = $request->validate([
            'status' => 'required|string'
        ]);

        $statuses = $project->statuses;
        if (!in_array($validated['status'], $statuses)) {
            $statuses[] = $validated['status'];
            $project->update(['statuses' => $statuses]);
        }

        try {
            broadcast(new DataChanged($request->user()->id, 'projects', (int)$id))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcasting failed in ProjectController@addStatus: ' . $e->getMessage());
        }

        return response()->json($project);
    }

    public function deleteStatus(Request $request, $id)
    {
        $this->ensureUserIdColumnExists();
        $project = $this->authorizedProject($id);
        $this->assertPermission('manage-projects');

        $validated = $request->validate([
            'status' => 'required|string',
            'fallback_status' => 'nullable|string'
        ]);

        $statuses = $project->statuses;
        if (count($statuses) <= 1) {
            return response()->json(['error' => 'يجب أن يحتوي المشروع على حالة واحدة على الأقل.'], 400);
        }

        $tasksCount = Task::where('project_id', $id)->where('status', $validated['status'])->count();

        if ($tasksCount > 0) {
            if (empty($validated['fallback_status'])) {
                return response()->json(['error' => 'لا يمكن حذف الحالة لوجود مهام بها. يرجى تحديد حالة بديلة.'], 400);
            }
            // Migrate tasks
            Task::where('project_id', $id)
                ->where('status', $validated['status'])
                ->update(['status' => $validated['fallback_status']]);
        }

        $newStatuses = array_values(array_filter($statuses, fn($s) => $s !== $validated['status']));
        $project->update(['statuses' => $newStatuses]);

        try {
            broadcast(new DataChanged($request->user()->id, 'projects', (int)$id))->toOthers();
        } catch (\Throwable $e) {
            Log::warning('Broadcasting failed in ProjectController@deleteStatus: ' . $e->getMessage());
        }

        return response()->json($project);
    }

    /**
     * AI-ready project context bundle (Claude/Gemini/GPT Projects & future MCP Server).
     */
    public function aiContext(Request $request, $id)
    {
        $this->ensureUserIdColumnExists();
        $project = $this->authorizedProject($id);

        $completedStatus = $project->completed_status ?? 'مكتمل';
        $tasks = Task::where('project_id', $project->id)
            ->orderByDesc('updated_at')
            ->get(['id', 'title', 'description', 'status', 'priority', 'deadline', 'subtasks', 'updated_at']);

        $openTasks = $tasks->filter(fn($t) => $t->status !== $completedStatus)->values();
        $notes = \App\Models\Note::where('project_id', $project->id)
            ->orderByDesc('updated_at')
            ->get(['id', 'title', 'content', 'updated_at']);
        $files = \App\Models\ProjectFile::where('project_id', $project->id)
            ->orderByDesc('created_at')
            ->get(['id', 'name', 'mime_type', 'size', 'created_at']);
        $resources = $project->resources ?? [];

        $lines = [];
        $lines[] = "# مشروع: {$project->name}";
        if (!empty($project->description)) {
            $lines[] = "> {$project->description}";
        }
        $lines[] = "";

        if (!empty($project->ai_brief)) {
            $lines[] = "## سياق وتعليمات المشروع (AI Brief)";
            $lines[] = trim($project->ai_brief);
            $lines[] = "";
        }

        if (!empty($resources)) {
            $lines[] = "## الروابط والموارد السريعة";
            foreach ($resources as $res) {
                $title = $res['title'] ?? 'رابط';
                $url = $res['url'] ?? '';
                $note = !empty($res['note']) ? " — {$res['note']}" : '';
                $lines[] = $url ? "- **{$title}**: {$url}{$note}" : "- **{$title}**{$note}";
            }
            $lines[] = "";
        }

        $lines[] = "## المهام المفتوحة ({$openTasks->count()})";
        if ($openTasks->isEmpty()) {
            $lines[] = "- لا توجد مهام مفتوحة حالياً.";
        } else {
            foreach ($openTasks as $t) {
                $meta = array_filter([
                    $t->status ? "الحالة: {$t->status}" : null,
                    $t->priority ? "الأولوية: {$t->priority}" : null,
                    $t->deadline ? "الموعد: {$t->deadline}" : null,
                ]);
                $metaStr = !empty($meta) ? ' (' . implode(' | ', $meta) . ')' : '';
                $lines[] = "- [ ] **{$t->title}**{$metaStr}";
                if (!empty($t->description)) {
                    $lines[] = "  - " . str_replace("\n", " ", mb_substr(strip_tags($t->description), 0, 240));
                }
                if (!empty($t->subtasks) && is_array($t->subtasks)) {
                    foreach ($t->subtasks as $st) {
                        $mark = !empty($st['completed']) ? 'x' : ' ';
                        $stTitle = $st['title'] ?? '';
                        if ($stTitle !== '') {
                            $lines[] = "  - [{$mark}] {$stTitle}";
                        }
                    }
                }
            }
        }
        $lines[] = "";

        if ($notes->isNotEmpty()) {
            $lines[] = "## مستندات وملاحظات المعرفة ({$notes->count()})";
            foreach ($notes as $n) {
                $lines[] = "### " . ($n->title ?: 'ملاحظة بدون عنوان');
                $lines[] = trim(strip_tags((string) $n->content));
                $lines[] = "";
            }
        }

        if ($files->isNotEmpty()) {
            $lines[] = "## الملفات المرفوعة ({$files->count()})";
            foreach ($files as $f) {
                $lines[] = "- {$f->name}";
            }
            $lines[] = "";
        }

        return response()->json([
            'project' => [
                'id' => $project->id,
                'name' => $project->name,
                'description' => $project->description,
                'ai_brief' => $project->ai_brief ?? '',
                'modules' => !empty($project->modules) ? $project->modules : Project::DEFAULT_MODULES,
                'resources' => $resources,
                'last_activity_at' => $project->last_activity_at?->toISOString(),
            ],
            'open_tasks' => $openTasks,
            'notes' => $notes,
            'files' => $files,
            'markdown' => implode("\n", $lines),
        ]);
    }

    /**
     * A project may only be filed under a category its owner created.
     */
    private function assertOwnedCategory(Request $request, $categoryId): void
    {
        if (empty($categoryId)) {
            return;
        }

        $owned = \App\Models\ProjectCategory::whereKey($categoryId)
            ->where('user_id', $request->user()->id)
            ->exists();

        if (! $owned) {
            abort(403, 'غير مصرح لك باستخدام هذا التصنيف.');
        }
    }
}
