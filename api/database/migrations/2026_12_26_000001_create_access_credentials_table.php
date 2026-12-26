<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('access_credentials')) {
            Schema::create('access_credentials', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
                $table->foreignId('project_id')->nullable()->constrained('projects')->nullOnDelete();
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

                $table->index(['user_id', 'project_id']);
            });
        }

        // Enable 'access' module on existing projects that already have custom module lists
        if (Schema::hasTable('projects') && Schema::hasColumn('projects', 'modules')) {
            DB::table('projects')
                ->whereNotNull('modules')
                ->select('id', 'modules')
                ->orderBy('id')
                ->chunkById(100, function ($projects) {
                    foreach ($projects as $project) {
                        $modules = json_decode($project->modules, true);
                        if (is_array($modules) && !in_array('access', $modules, true)) {
                            $modules[] = 'access';
                            DB::table('projects')
                                ->where('id', $project->id)
                                ->update(['modules' => json_encode(array_values($modules))]);
                        }
                    }
                });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('access_credentials');
    }
};
