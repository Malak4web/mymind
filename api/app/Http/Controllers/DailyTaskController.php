<?php

namespace App\Http\Controllers;

use App\Models\DailyTask;
use App\Events\DataChanged;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

class DailyTaskController extends Controller
{
    private function ensureColumnsExist(): void
    {
        try {
            if (!Schema::hasColumn('daily_tasks', 'subtasks')) {
                Schema::table('daily_tasks', function (Blueprint $table) {
                    $table->json('subtasks')->nullable()->after('notes');
                });
            }
            if (!Schema::hasColumn('daily_tasks', 'project_id')) {
                Schema::table('daily_tasks', function (Blueprint $table) {
                    $table->unsignedBigInteger('project_id')->nullable()->after('user_id')->index();
                });
            }
        } catch (\Throwable $e) {
            // Non-fatal
        }
    }

    public function index(Request $request)
    {
        $this->ensureColumnsExist();
        $user = $this->currentUser($request);

        $query = DailyTask::where('user_id', $user->id);

        // The journal is date-navigated; without this filter every day showed
        // the same list forever.
        if ($request->filled('date')) {
            $query->whereDate('due_date', $request->query('date'));
        } elseif ($request->filled('from') && $request->filled('to')) {
            $query->whereDate('due_date', '>=', $request->query('from'))
                  ->whereDate('due_date', '<=', $request->query('to'));
        }

        return response()->json(
            $query->orderBy('sort_order', 'asc')
                  ->orderBy('created_at', 'desc')
                  ->get()
        );
    }

    public function store(Request $request)
    {
        $this->ensureColumnsExist();
        $user = $this->currentUser($request);
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'notes' => 'nullable|string|max:5000',
            'subtasks' => 'nullable|array',
            'project_id' => 'nullable|integer',
            'category' => 'nullable|string',
            'priority' => 'nullable|string',
            'due_date' => 'nullable|date',
            'due_time' => 'nullable|string',
            'reminder_at' => 'nullable|date',
            'reminder_repeat' => 'nullable|string|in:none,daily,weekly,monthly',
            'reminder_sent_at' => 'nullable|date',
            'completed' => 'nullable|boolean',
            'sort_order' => 'nullable|integer'
        ]);

        $minOrder = DailyTask::where('user_id', $user->id)->min('sort_order');
        $defaultSortOrder = $minOrder !== null ? ($minOrder - 1) : 0;

        $task = DailyTask::create([
            'user_id' => $user->id,
            'project_id' => $validated['project_id'] ?? null,
            'due_date' => $validated['due_date'] ?? now()->toDateString(),
            'title' => $validated['title'],
            'notes' => $validated['notes'] ?? null,
            'subtasks' => $validated['subtasks'] ?? [],
            'category' => $validated['category'] ?? 'عام',
            'priority' => $validated['priority'] ?? 'متوسطة',
            'due_time' => $validated['due_time'] ?? null,
            'reminder_at' => $validated['reminder_at'] ?? null,
            'reminder_repeat' => $validated['reminder_repeat'] ?? 'none',
            'reminder_sent_at' => $validated['reminder_sent_at'] ?? null,
            'completed' => $validated['completed'] ?? false,
            'sort_order' => $validated['sort_order'] ?? $defaultSortOrder
        ]);

        try {
            if ($request->user()) {
                broadcast(new DataChanged($request->user()->id, 'daily_tasks'))->toOthers();
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Broadcasting failed in DailyTaskController: ' . $e->getMessage());
        }

        return response()->json($task, 201);
    }

    public function update(Request $request, $id)
    {
        $this->ensureColumnsExist();
        $task = $this->currentUser($request)->dailyTasks()->findOrFail($id);

        $validated = $request->validate([
            'title' => 'nullable|string|max:255',
            'notes' => 'nullable|string|max:5000',
            'subtasks' => 'nullable|array',
            'project_id' => 'nullable|integer',
            'category' => 'nullable|string',
            'priority' => 'nullable|string',
            'due_date' => 'nullable|date',
            'due_time' => 'nullable|string',
            'reminder_at' => 'nullable',
            'reminder_repeat' => 'nullable|string|in:none,daily,weekly,monthly',
            'reminder_sent_at' => 'nullable',
            'completed' => 'nullable|boolean',
            'sort_order' => 'nullable|integer'
        ]);

        $task->update(array_filter($validated, fn($val) => $val !== null));

        // Allow explicitly clearing nullable fields
        $dirty = false;
        if ($request->has('notes') && ($request->input('notes') === null || $request->input('notes') === '')) {
            $task->notes = null;
            $dirty = true;
        }
        if ($request->has('due_time') && ($request->input('due_time') === null || $request->input('due_time') === '')) {
            $task->due_time = null;
            $dirty = true;
        }
        if ($request->has('reminder_at') && $request->input('reminder_at') === null) {
            $task->reminder_at = null;
            $task->reminder_repeat = 'none';
            $dirty = true;
        }
        if ($dirty) {
            $task->save();
        }

        try {
            if ($request->user()) {
                broadcast(new DataChanged($request->user()->id, 'daily_tasks'))->toOthers();
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Broadcasting failed in DailyTaskController: ' . $e->getMessage());
        }

        return response()->json($task);
    }

    public function destroy(Request $request, $id)
    {
        $task = $this->currentUser($request)->dailyTasks()->findOrFail($id);
        $task->delete();

        try {
            if ($request->user()) {
                broadcast(new DataChanged($request->user()->id, 'daily_tasks'))->toOthers();
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Broadcasting failed in DailyTaskController: ' . $e->getMessage());
        }

        return response()->json(['message' => 'تم حذف المهمة اليومية بنجاح']);
    }

    public function reorder(Request $request)
    {
        $user = $this->currentUser($request);

        $request->validate([
            'ids' => 'required|array',
            'ids.*' => 'integer',
        ]);

        foreach ($request->input('ids', []) as $index => $id) {
            DailyTask::where('user_id', $user->id)
                ->where('id', $id)
                ->update(['sort_order' => $index]);
        }

        try {
            if ($request->user()) {
                broadcast(new DataChanged($user->id, 'daily_tasks'))->toOthers();
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Broadcasting failed in DailyTaskController@reorder: ' . $e->getMessage());
        }

        return response()->json(['message' => 'تم حفظ الترتيب الجديد']);
    }

    public function sync(Request $request)
    {
        $user = $this->currentUser($request);
        $tasks = $request->input('tasks', []);

        if (is_array($tasks)) {
            foreach ($tasks as $t) {
                if (empty($t['title'])) continue;
                
                $existing = DailyTask::where('title', $t['title'])
                    ->where('user_id', $user->id)
                    ->first();

                $reminderAt = $t['reminderAt'] ?? ($t['reminder_at'] ?? null);
                $reminderRepeat = $t['reminderRepeat'] ?? ($t['reminder_repeat'] ?? 'none');

                if ($existing) {
                    $existing->update([
                        'notes' => array_key_exists('notes', $t) ? $t['notes'] : $existing->notes,
                        'category' => $t['category'] ?? $existing->category,
                        'priority' => $t['priority'] ?? $existing->priority,
                        'due_time' => $t['dueTime'] ?? ($t['due_time'] ?? $existing->due_time),
                        'reminder_at' => $reminderAt !== null ? $reminderAt : $existing->reminder_at,
                        'reminder_repeat' => $reminderRepeat ?: $existing->reminder_repeat,
                        'completed' => isset($t['completed']) ? (bool)$t['completed'] : $existing->completed,
                        'sort_order' => $t['sortOrder'] ?? ($t['sort_order'] ?? $existing->sort_order)
                    ]);
                } else {
                    DailyTask::create([
                        'user_id' => $user->id,
                        'due_date' => $t['dueDate'] ?? ($t['due_date'] ?? now()->toDateString()),
                        'title' => $t['title'],
                        'notes' => $t['notes'] ?? null,
                        'category' => $t['category'] ?? 'عام',
                        'priority' => $t['priority'] ?? 'متوسطة',
                        'due_time' => $t['dueTime'] ?? ($t['due_time'] ?? null),
                        'reminder_at' => $reminderAt,
                        'reminder_repeat' => $reminderRepeat,
                        'completed' => !empty($t['completed']),
                        'sort_order' => $t['sortOrder'] ?? ($t['sort_order'] ?? 0)
                    ]);
                }
            }
        }

        try {
            if ($request->user()) {
                broadcast(new DataChanged($request->user()->id, 'daily_tasks'))->toOthers();
            }
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('Broadcasting failed in DailyTaskController: ' . $e->getMessage());
        }

        return $this->index($request);
    }
}
