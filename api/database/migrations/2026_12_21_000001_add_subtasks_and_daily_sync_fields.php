<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tasks', function (Blueprint $table) {
            if (!Schema::hasColumn('tasks', 'subtasks')) {
                $table->json('subtasks')->nullable()->after('priority');
            }
            if (!Schema::hasColumn('tasks', 'show_in_daily')) {
                $table->boolean('show_in_daily')->default(true)->after('subtasks');
            }
        });

        Schema::table('daily_tasks', function (Blueprint $table) {
            if (!Schema::hasColumn('daily_tasks', 'subtasks')) {
                $table->json('subtasks')->nullable()->after('notes');
            }
            if (!Schema::hasColumn('daily_tasks', 'project_id')) {
                $table->unsignedBigInteger('project_id')->nullable()->after('user_id')->index();
            }
        });
    }

    public function down(): void
    {
        Schema::table('tasks', function (Blueprint $table) {
            foreach (['subtasks', 'show_in_daily'] as $col) {
                if (Schema::hasColumn('tasks', $col)) {
                    $table->dropColumn($col);
                }
            }
        });

        Schema::table('daily_tasks', function (Blueprint $table) {
            foreach (['subtasks', 'project_id'] as $col) {
                if (Schema::hasColumn('daily_tasks', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
