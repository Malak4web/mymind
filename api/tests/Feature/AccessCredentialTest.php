<?php

namespace Tests\Feature;

use App\Models\AccessCredential;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AccessCredentialTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_create_credential_linked_to_project_and_password_is_encrypted_at_rest(): void
    {
        $user = User::factory()->create();
        $project = Project::create([
            'user_id' => $user->id,
            'name' => 'مشروع النور',
        ]);

        Sanctum::actingAs($user);

        $response = $this->postJson('/api/access-credentials', [
            'title' => 'لوحة تحكم cPanel',
            'project_id' => $project->id,
            'category' => 'hosting',
            'url' => 'https://cpanel.alnoor.com',
            'username' => 'alnoor',
            'email' => 'admin@alnoor.com',
            'password' => 'TopSecret#2026',
            'notes' => 'Port 2083',
            'is_pinned' => true,
        ]);

        $response->assertStatus(201)
            ->assertJsonFragment([
                'title' => 'لوحة تحكم cPanel',
                'project_id' => $project->id,
                'password' => 'TopSecret#2026',
                'is_pinned' => true,
            ]);

        $id = $response->json('id');
        $rawPassword = DB::table('access_credentials')->where('id', $id)->value('password');
        $this->assertNotEquals('TopSecret#2026', $rawPassword);
    }

    public function test_user_can_reassign_credential_from_unassigned_to_project(): void
    {
        $user = User::factory()->create();
        $project = Project::create([
            'user_id' => $user->id,
            'name' => 'متجر الأفق',
        ]);

        Sanctum::actingAs($user);

        $created = $this->postJson('/api/access-credentials', [
            'title' => 'Cloudflare DNS',
            'category' => 'domain',
            'username' => 'ops@ofoq.com',
        ])->assertStatus(201);

        $credId = $created->json('id');

        $this->putJson("/api/access-credentials/{$credId}", [
            'project_id' => $project->id,
        ])->assertOk()
          ->assertJsonFragment([
              'id' => $credId,
              'project_id' => $project->id,
          ]);

        $this->getJson("/api/access-credentials?project_id={$project->id}")
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonFragment(['title' => 'Cloudflare DNS']);
    }

    public function test_other_user_cannot_access_or_link_to_unauthorized_project(): void
    {
        $owner = User::factory()->create();
        $intruder = User::factory()->create();

        $project = Project::create([
            'user_id' => $owner->id,
            'name' => 'مشروع خاص',
        ]);

        $credential = AccessCredential::create([
            'user_id' => $owner->id,
            'project_id' => $project->id,
            'title' => 'حساب سري',
            'password' => 'HiddenPass123',
        ]);

        Sanctum::actingAs($intruder);

        $this->getJson('/api/access-credentials')
            ->assertOk()
            ->assertJsonCount(0);

        $this->postJson('/api/access-credentials', [
            'title' => 'محاولة اختراق',
            'project_id' => $project->id,
        ])->assertStatus(403);

        $this->putJson("/api/access-credentials/{$credential->id}", [
            'title' => 'تعديل غير مصرح',
        ])->assertStatus(403);

        $this->deleteJson("/api/access-credentials/{$credential->id}")
            ->assertStatus(403);
    }
}
