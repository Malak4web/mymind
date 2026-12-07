<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_tasks', function (Blueprint $table) {
            if (!Schema::hasColumn('daily_tasks', 'notes')) {
                $table->text('notes')->nullable()->after('title');
            }
            if (!Schema::hasColumn('daily_tasks', 'sort_order')) {
                $table->integer('sort_order')->default(0)->after('completed')->index();
            }
        });
    }

    public function down(): void
    {
        Schema::table('daily_tasks', function (Blueprint $table) {
            if (Schema::hasColumn('daily_tasks', 'notes')) {
                $table->dropColumn('notes');
            }
            if (Schema::hasColumn('daily_tasks', 'sort_order')) {
                $table->dropColumn('sort_order');
            }
        });
    }
};
