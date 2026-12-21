<?php

namespace App\Http\Controllers;

use App\Events\DataChanged;
use App\Models\Project;
use App\Models\Task;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

class TaskController extends Controller
{
    private function ensureTaskEnhancementColumns(): void
    {
        try {
            if (!Schema::hasColumn('tasks', 'subtasks')) {
                Schema::table('tasks', function (Blueprint $table) {
                    $table->json('subtasks')->nullable()->after('priority');
                });
            }
            if (!Schema::hasColumn('tasks', 'show_in_daily')) {
                Schema::table('tasks', function (Blueprint $table) {
                    $table->boolean('show_in_daily')->default(true)->after('subtasks');
                });
            }
        } catch (\Throwable $e) {
            // Non-fatal
        }
    }

    /**
     * All tasks across every accessible live project (powers Today Hub & Unified Calendar).
     */
    public function allForUser(Request $request)
    {
        $this->ensureTaskEnhancementColumns();
        $user = $request->user();
        if (!$user) {
            return response()->json(['error' => 'Unauthenticated'], 401);
        }

        $projects = Project::where('is_deleted', false)
            ->where(function ($q) use ($user) {
                $q->where('user_id', $user->id)
                  ->orWhereHas('users', function ($uq) use ($user) {
                      $uq->where('users.id', $user->id);
                  });
            })
            ->get(['id', 'name', 'icon', 'accent_color', 'completed_status', 'statuses'])
            ->keyBy('id');

        if ($projects->isEmpty()) {
            return response()->json([]);
        }

        $tasks = Task::whereIn('project_id', $projects->keys())
            ->orderByDesc('updated_at')
            ->get()
            ->map(function ($t) use ($projects) {
                $proj = $projects->get($t->project_id);
                $arr = $t->toArray();
                $arr['subtasks'] = is_array($t->subtasks) ? $t->subtasks : [];
                $arr['show_in_daily'] = $t->show_in_daily ?? true;
                $arr['project_name'] = $proj?->name ?? '';
                $arr['project_icon'] = $proj?->icon ?? '📁';
                $arr['project_completed_status'] = $proj?->completed_status ?? 'مكتمل';
                return $arr;
            });

        return response()->json($tasks);
    }

    public function index($projectId)
    {
        $this->ensureTaskEnhancementColumns();
        $project = $this->authorizedProject($projectId);

        return response()->json($project->tasks()->with(['attachments', 'customFieldValues.definition', 'comments'])->get());
    }

    public function store(Request $request, $projectId)
    {
        $this->ensureTaskEnhancementColumns();
        $project = $this->authorizedProject($projectId);
        $this->assertPermission('manage-tasks');

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'status' => 'nullable|string',
            'priority' => 'nullable|string|max:255',
            'start_date' => 'nullable|date',
            'deadline' => 'nullable|date',
            'subtasks' => 'nullable|array',
            'show_in_daily' => 'nullable|boolean'
        ]);

        if (!empty($validated['start_date'])) {
            try {
                new \DateTime($validated['start_date']);
            } catch (\Throwable $e) {
                return response()->json(['error' => 'تاريخ غير صالح'], 422);
            }
        }
        if (!empty($validated['deadline'])) {
            try {
                new \DateTime($validated['deadline']);
            } catch (\Throwable $e) {
                return response()->json(['error' => 'تاريخ غير صالح'], 422);
            }
        }

        if (!empty($validated['start_date']) && !empty($validated['deadline'])) {
            try {
                if (new \DateTime($validated['deadline']) < new \DateTime($validated['start_date'])) {
                    return response()->json(['error' => 'تاريخ التسليم لا يمكن أن يكون قبل تاريخ البدء'], 422);
                }
            } catch (\Throwable $e) {
                return response()->json(['error' => 'تاريخ غير صالح'], 422);
            }
        }

        $task = Task::create([
            'project_id' => $projectId,
            'title' => $validated['title'],
            'description' => $validated['description'] ?? null,
            'status' => $validated['status'] ?? ($project->statuses[0] ?? 'بانتظار البدء'),
            'priority' => $validated['priority'] ?? 'متوسط',
            'start_date' => $validated['start_date'] ?? null,
            'deadline' => $validated['deadline'] ?? null,
            'subtasks' => $validated['subtasks'] ?? [],
            'show_in_daily' => $validated['show_in_daily'] ?? true
        ]);

        try {
            $project->update(['last_activity_at' => now()]);
        } catch (\Throwable $e) {
            // Non-fatal if column not yet migrated
        }

        broadcast(new DataChanged($request->user()->id, 'tasks', $task->project_id))->toOthers();

        return response()->json($task, 201);
    }

    public function update(Request $request, $id)
    {
        $this->ensureTaskEnhancementColumns();
        $task = Task::findOrFail($id);
        $this->authorizedProject($task->project_id, withTrashed: true);
        $this->assertPermission('manage-tasks');

        $validated = $request->validate([
            'title' => 'nullable|string|max:255',
            'description' => 'nullable|string',
            'status' => 'nullable|string',
            'priority' => 'nullable|string|max:255',
            'start_date' => 'nullable|date',
            'deadline' => 'nullable|date',
            'project_id' => 'nullable|integer|exists:projects,id',
            'subtasks' => 'nullable|array',
            'show_in_daily' => 'nullable|boolean'
        ]);

        // Moving a task between projects requires access to the destination too.
        if (!empty($validated['project_id']) && (int) $validated['project_id'] !== (int) $task->project_id) {
            $this->assertProjectAccess(Project::findOrFail($validated['project_id']));
        }

        $start = $request->input('start_date', $task->start_date);
        $end = $request->input('deadline', $task->deadline);

        if (!empty($start)) {
            try {
                new \DateTime($start);
            } catch (\Throwable $e) {
                return response()->json(['error' => 'تاريخ غير صالح'], 422);
            }
        }
        if (!empty($end)) {
            try {
                new \DateTime($end);
            } catch (\Throwable $e) {
                return response()->json(['error' => 'تاريخ غير صالح'], 422);
            }
        }

        if (!empty($start) && !empty($end)) {
            try {
                if (new \DateTime($end) < new \DateTime($start)) {
                    return response()->json(['error' => 'تاريخ التسليم لا يمكن أن يكون قبل تاريخ البدء'], 422);
                }
            } catch (\Throwable $e) {
                return response()->json(['error' => 'تاريخ غير صالح'], 422);
            }
        }

        $task->update($validated);

        try {
            Project::whereKey($task->project_id)->update(['last_activity_at' => now()]);
        } catch (\Throwable $e) {
            // Non-fatal
        }

        broadcast(new DataChanged($request->user()->id, 'tasks', $task->project_id))->toOthers();

        return response()->json($task);
    }

    public function destroy($id)
    {
        $task = Task::findOrFail($id);
        $this->authorizedProject($task->project_id, withTrashed: true);
        $this->assertPermission('manage-tasks');

        $projectId = $task->project_id;
        $task->delete();

        broadcast(new DataChanged(request()->user()->id, 'tasks', $projectId))->toOthers();

        return response()->json(['message' => 'تم حذف المهمة بنجاح']);
    }
}
