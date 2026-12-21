<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (!Schema::hasColumn('social_accounts', 'project_id')) {
            Schema::table('social_accounts', function (Blueprint $table) {
                $table->foreignId('project_id')
                    ->nullable()
                    ->after('user_id')
                    ->constrained('projects')
                    ->nullOnDelete();
                $table->index(['user_id', 'project_id']);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('social_accounts', 'project_id')) {
            Schema::table('social_accounts', function (Blueprint $table) {
                $table->dropIndex(['user_id', 'project_id']);
                $table->dropConstrainedForeignId('project_id');
            });
        }
    }
};
