<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            if (!Schema::hasColumn('projects', 'ai_brief')) {
                $table->longText('ai_brief')->nullable()->after('description');
            }
            if (!Schema::hasColumn('projects', 'modules')) {
                $table->json('modules')->nullable()->after('column_orders');
            }
            if (!Schema::hasColumn('projects', 'resources')) {
                $table->json('resources')->nullable()->after('modules');
            }
            if (!Schema::hasColumn('projects', 'accent_color')) {
                $table->string('accent_color', 32)->nullable()->after('resources');
            }
            if (!Schema::hasColumn('projects', 'icon')) {
                $table->string('icon', 32)->nullable()->after('accent_color');
            }
            if (!Schema::hasColumn('projects', 'last_activity_at')) {
                $table->timestamp('last_activity_at')->nullable()->after('icon')->index();
            }
        });
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $cols = ['ai_brief', 'modules', 'resources', 'accent_color', 'icon', 'last_activity_at'];
            foreach ($cols as $col) {
                if (Schema::hasColumn('projects', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
