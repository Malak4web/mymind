<?php

namespace Tests\Feature;

use App\Models\DailyTask;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DailyTaskEnhancementsTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $role = Role::create(['name' => 'عضو', 'description' => 'عضو']);
        $this->user = User::create([
            'name' => 'Test User',
            'email' => 'daily@mymind.com',
            'password' => bcrypt('password123'),
            'role_id' => $role->id,
        ]);

        Sanctum::actingAs($this->user);
    }

    public function test_can_create_edit_and_clear_note_on_daily_task(): void
    {
        $createRes = $this->postJson('/api/daily-tasks', [
            'title' => 'اعمل خطة للسوشيال ميديا',
            'notes' => 'التركيز على ريلز انستجرام',
            'category' => 'عمل',
            'priority' => 'عالية',
        ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('notes', 'التركيز على ريلز انستجرام');

        $taskId = $createRes->json('id');

        $updateRes = $this->putJson("/api/daily-tasks/{$taskId}", [
            'title' => 'خطة سوشيال ميديا معدلة',
            'notes' => 'ملاحظة محدثة بالتفاصيل',
            'category' => 'تسويق',
        ]);

        $updateRes->assertStatus(200)
            ->assertJsonPath('title', 'خطة سوشيال ميديا معدلة')
            ->assertJsonPath('notes', 'ملاحظة محدثة بالتفاصيل')
            ->assertJsonPath('category', 'تسويق');

        // Clearing note explicitly
        $clearRes = $this->putJson("/api/daily-tasks/{$taskId}", [
            'notes' => '',
        ]);

        $clearRes->assertStatus(200)
            ->assertJsonPath('notes', null);
    }

    public function test_can_reorder_daily_tasks_and_persist_sort_order(): void
    {
        $t1 = DailyTask::create(['user_id' => $this->user->id, 'title' => 'مهمة 1', 'sort_order' => 0]);
        $t2 = DailyTask::create(['user_id' => $this->user->id, 'title' => 'مهمة 2', 'sort_order' => 1]);
        $t3 = DailyTask::create(['user_id' => $this->user->id, 'title' => 'مهمة 3', 'sort_order' => 2]);

        $this->postJson('/api/daily-tasks/reorder', [
            'ids' => [$t3->id, $t1->id, $t2->id],
        ])->assertStatus(200);

        $listRes = $this->getJson('/api/daily-tasks');
        $listRes->assertStatus(200);

        $orderedIds = collect($listRes->json())->pluck('id')->all();
        $this->assertEquals([$t3->id, $t1->id, $t2->id], $orderedIds);
    }
}
