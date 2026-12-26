<?php

namespace App\Http\Controllers;

use App\Events\DataChanged;
use App\Models\AccessCredential;
use App\Models\Project;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class AccessCredentialController extends Controller
{
    private function ensureTableExists(): void
    {
        try {
            if (!Schema::hasTable('access_credentials')) {
                Schema::create('access_credentials', function (Blueprint $table) {
                    $table->id();
                    $table->unsignedBigInteger('user_id')->index();
                    $table->unsignedBigInteger('project_id')->nullable()->index();
                    $table->string('title', 255);
                    $table->string('category', 64)->default('website')->index();
                    $table->string('url', 1000)->nullable();
                    $table->string('username', 255)->nullable();
                    $table->string('email', 255)->nullable();
                    $table->text('password')->nullable();
                    $table->text('notes')->nullable();
                    $table->boolean('is_pinned')->default(false)->index();
                    $table->integer('sort_order')->default(0);
                    $table->timestamps();
                });
            }
        } catch (\Throwable $e) {
            Log::error('Failed to ensure access_credentials table: ' . $e->getMessage());
        }
    }

    /**
     * Resolve IDs of all projects the user can access (owner or member).
     */
    private function accessibleProjectIds(int $userId): array
    {
        return Project::where(function ($q) use ($userId) {
            $q->where('user_id', $userId)
              ->orWhereHas('users', function ($uq) use ($userId) {
                  $uq->where('users.id', $userId);
              });
        })->pluck('id')->all();
    }

    /**
     * Assert the current user can view/modify a credential.
     */
    private function assertCredentialAccess(AccessCredential $credential): void
    {
        $user = $this->currentUser();

        if ((int) $credential->user_id === (int) $user->id) {
            return;
        }

        if ($credential->project_id !== null) {
            $project = Project::withTrashed()->find($credential->project_id);
            if ($project) {
                $this->assertProjectAccess($project);
                return;
            }
        }

        abort(403, 'غير مصرح لك بالوصول إلى بيانات الدخول هذه.');
    }

    public function index(Request $request)
    {
        $user = $this->currentUser($request);
        $this->ensureTableExists();

        $accessibleIds = $this->accessibleProjectIds($user->id);

        $query = AccessCredential::with([
            'project:id,name,icon,accent_color',
            'user:id,name',
        ])->where(function ($q) use ($user, $accessibleIds) {
            $q->where('user_id', $user->id);
            if (!empty($accessibleIds)) {
                $q->orWhereIn('project_id', $accessibleIds);
            }
        });

        $projectFilter = $request->query('project_id');
        if ($projectFilter === 'unassigned' || $projectFilter === 'none') {
            $query->whereNull('project_id');
        } elseif ($projectFilter !== null && $projectFilter !== '' && $projectFilter !== 'all') {
            $project = $this->authorizedProject((int) $projectFilter);
            $query->where('project_id', $project->id);
        }

        if ($request->filled('category') && $request->query('category') !== 'all') {
            $query->where('category', $request->query('category'));
        }

        if ($request->filled('q')) {
            $search = trim((string) $request->query('q'));
            $query->where(function ($sq) use ($search) {
                $sq->where('title', 'like', "%{$search}%")
                   ->orWhere('url', 'like', "%{$search}%")
                   ->orWhere('username', 'like', "%{$search}%")
                   ->orWhere('email', 'like', "%{$search}%")
                   ->orWhere('notes', 'like', "%{$search}%");
            });
        }

        $credentials = $query
            ->orderByDesc('is_pinned')
            ->orderBy('sort_order')
            ->orderByDesc('updated_at')
            ->get();

        return response()->json($credentials);
    }

    public function store(Request $request)
    {
        $user = $this->currentUser($request);
        $this->ensureTableExists();

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'project_id' => 'nullable|integer|exists:projects,id',
            'category' => ['nullable', 'string', Rule::in(AccessCredential::CATEGORIES)],
            'url' => 'nullable|string|max:1000',
            'username' => 'nullable|string|max:255',
            'email' => 'nullable|string|max:255',
            'password' => 'nullable|string|max:2000',
            'notes' => 'nullable|string|max:5000',
            'is_pinned' => 'nullable|boolean',
            'sort_order' => 'nullable|integer',
        ]);

        if (array_key_exists('project_id', $validated) && $validated['project_id'] !== null) {
            $this->authorizedProject($validated['project_id']);
        }

        $credential = AccessCredential::create([
            'user_id' => $user->id,
            'project_id' => $validated['project_id'] ?? null,
            'title' => trim($validated['title']),
            'category' => $validated['category'] ?? 'website',
            'url' => isset($validated['url']) && trim($validated['url']) !== '' ? trim($validated['url']) : null,
            'username' => isset($validated['username']) && trim($validated['username']) !== '' ? trim($validated['username']) : null,
            'email' => isset($validated['email']) && trim($validated['email']) !== '' ? trim($validated['email']) : null,
            'password' => isset($validated['password']) && $validated['password'] !== '' ? $validated['password'] : null,
            'notes' => isset($validated['notes']) && trim($validated['notes']) !== '' ? trim($validated['notes']) : null,
            'is_pinned' => (bool) ($validated['is_pinned'] ?? false),
            'sort_order' => (int) ($validated['sort_order'] ?? 0),
        ]);

        $credential->load(['project:id,name,icon,accent_color', 'user:id,name']);

        broadcast(new DataChanged($user->id, 'access_credentials', $credential->project_id))->toOthers();

        return response()->json($credential, 201);
    }

    public function update(Request $request, $id)
    {
        $user = $this->currentUser($request);
        $this->ensureTableExists();

        $credential = AccessCredential::findOrFail($id);
        $this->assertCredentialAccess($credential);

        $validated = $request->validate([
            'title' => 'sometimes|required|string|max:255',
            'project_id' => 'nullable|integer|exists:projects,id',
            'category' => ['nullable', 'string', Rule::in(AccessCredential::CATEGORIES)],
            'url' => 'nullable|string|max:1000',
            'username' => 'nullable|string|max:255',
            'email' => 'nullable|string|max:255',
            'password' => 'nullable|string|max:2000',
            'notes' => 'nullable|string|max:5000',
            'is_pinned' => 'nullable|boolean',
            'sort_order' => 'nullable|integer',
        ]);

        if (array_key_exists('project_id', $validated) && $validated['project_id'] !== null) {
            $this->authorizedProject($validated['project_id']);
        }

        $updates = [];
        if (array_key_exists('title', $validated)) {
            $updates['title'] = trim($validated['title']);
        }
        if (array_key_exists('project_id', $validated)) {
            $updates['project_id'] = $validated['project_id'];
        }
        if (array_key_exists('category', $validated) && $validated['category']) {
            $updates['category'] = $validated['category'];
        }
        if (array_key_exists('url', $validated)) {
            $updates['url'] = $validated['url'] !== null && trim($validated['url']) !== '' ? trim($validated['url']) : null;
        }
        if (array_key_exists('username', $validated)) {
            $updates['username'] = $validated['username'] !== null && trim($validated['username']) !== '' ? trim($validated['username']) : null;
        }
        if (array_key_exists('email', $validated)) {
            $updates['email'] = $validated['email'] !== null && trim($validated['email']) !== '' ? trim($validated['email']) : null;
        }
        if (array_key_exists('password', $validated)) {
            $updates['password'] = $validated['password'] !== null && $validated['password'] !== '' ? $validated['password'] : null;
        }
        if (array_key_exists('notes', $validated)) {
            $updates['notes'] = $validated['notes'] !== null && trim($validated['notes']) !== '' ? trim($validated['notes']) : null;
        }
        if (array_key_exists('is_pinned', $validated)) {
            $updates['is_pinned'] = (bool) $validated['is_pinned'];
        }
        if (array_key_exists('sort_order', $validated)) {
            $updates['sort_order'] = (int) $validated['sort_order'];
        }

        $credential->update($updates);
        $credential->load(['project:id,name,icon,accent_color', 'user:id,name']);

        broadcast(new DataChanged($user->id, 'access_credentials', $credential->project_id))->toOthers();

        return response()->json($credential);
    }

    public function destroy(Request $request, $id)
    {
        $user = $this->currentUser($request);
        $this->ensureTableExists();

        $credential = AccessCredential::findOrFail($id);
        $this->assertCredentialAccess($credential);

        $projectId = $credential->project_id;
        $credential->delete();

        broadcast(new DataChanged($user->id, 'access_credentials', $projectId))->toOthers();

        return response()->json(['message' => 'تم حذف بيانات الوصول بنجاح']);
    }
}
