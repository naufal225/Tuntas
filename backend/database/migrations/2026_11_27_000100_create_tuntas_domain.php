<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('CREATE EXTENSION IF NOT EXISTS pg_trgm');
        }

        Schema::create('units', function (Blueprint $t) {
            $t->id();
            $t->string('name')->unique();
            $t->string('slug')->unique();
            $t->string('description')->nullable();
            $t->foreignId('head_user_id')->nullable();
            $t->timestamps();
        });

        Schema::table('users', function (Blueprint $t) {
            $t->string('role')->default('student')->index();
            $t->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $t->string('nim')->nullable();
            $t->string('phone')->nullable();
            $t->string('telegram_chat_id')->nullable()->index();
        });

        Schema::create('buildings', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->string('name');
            $t->decimal('lat', 10, 7)->nullable();
            $t->decimal('lng', 10, 7)->nullable();
            $t->timestamps();
        });

        Schema::create('floors', function (Blueprint $t) {
            $t->id();
            $t->foreignId('building_id')->constrained()->cascadeOnDelete();
            $t->string('name');
            $t->integer('level')->default(1);
            $t->timestamps();
        });

        Schema::create('rooms', function (Blueprint $t) {
            $t->id();
            $t->foreignId('floor_id')->constrained()->cascadeOnDelete();
            $t->foreignId('building_id')->constrained()->cascadeOnDelete();
            $t->string('code')->unique();
            $t->string('name');
            $t->string('kind')->default('kelas');
            $t->boolean('is_public_area')->default(false);
            $t->timestamps();
        });

        Schema::create('assets', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->string('name');
            $t->string('type')->index();
            $t->foreignId('room_id')->constrained()->cascadeOnDelete();
            $t->date('installed_at')->nullable();
            $t->string('notes')->nullable();
            $t->timestamps();
        });

        Schema::create('admin_services', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->string('slug')->unique();
            $t->string('category');
            $t->text('description');
            $t->json('sop');
            $t->json('required_documents');
            $t->unsignedSmallInteger('estimate_working_days')->default(3);
            $t->string('location_hint')->nullable();
            $t->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamps();
        });

        Schema::create('reports', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->string('tracking_code')->unique();
            $t->foreignId('reporter_id')->nullable()->constrained('users')->nullOnDelete();
            $t->boolean('is_anonymous')->default(false);
            $t->string('channel')->default('web');
            $t->string('type')->index();
            $t->string('category')->index();
            $t->string('title');
            $t->text('description')->nullable();
            $t->text('sensitive_description')->nullable(); // encrypted cast
            $t->foreignId('building_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('floor_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('room_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('asset_id')->nullable()->constrained()->nullOnDelete();
            $t->decimal('lat', 10, 7)->nullable();
            $t->decimal('lng', 10, 7)->nullable();
            $t->string('urgency')->default('medium')->index();
            $t->string('status')->default('submitted')->index();
            $t->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $t->decimal('priority_score', 8, 2)->default(0)->index();
            $t->timestamp('sla_response_due_at')->nullable();
            $t->timestamp('sla_resolve_due_at')->nullable()->index();
            $t->timestamp('sla_paused_at')->nullable();
            $t->unsignedInteger('sla_paused_total_seconds')->default(0);
            $t->unsignedTinyInteger('escalation_level')->default(0)->index();
            $t->timestamp('first_response_at')->nullable();
            $t->timestamp('resolved_at')->nullable();
            $t->timestamp('confirmed_at')->nullable();
            $t->timestamp('closed_at')->nullable();
            $t->boolean('auto_closed')->default(false);
            $t->unsignedTinyInteger('rating')->nullable();
            $t->string('rating_comment', 500)->nullable();
            $t->unsignedSmallInteger('reopen_count')->default(0);
            $t->foreignId('duplicate_of_id')->nullable()->constrained('reports')->nullOnDelete();
            $t->unsignedInteger('supporters_count')->default(0);
            $t->boolean('safety_risk')->default(false);
            $t->string('ai_source')->nullable();
            $t->string('ai_category')->nullable();
            $t->string('ai_urgency')->nullable();
            $t->string('ai_unit')->nullable();
            $t->text('ai_summary')->nullable();
            $t->decimal('ai_confidence', 4, 3)->nullable();
            $t->json('ai_raw')->nullable();
            $t->boolean('ai_accepted')->nullable();
            $t->boolean('is_public')->default(true);
            $t->foreignId('service_id')->nullable()->constrained('admin_services')->nullOnDelete();
            $t->json('documents_checklist')->nullable();
            $t->string('rejection_reason', 1000)->nullable();
            $t->string('reporter_chat_id')->nullable();
            $t->timestamps();

            $t->index(['status', 'unit_id']);
            $t->index(['building_id', 'status']);
            $t->index('created_at');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('CREATE INDEX reports_title_trgm ON reports USING gin ((title || \' \' || coalesce(description, \'\')) gin_trgm_ops)');
        }

        Schema::create('report_attachments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('report_id')->constrained()->cascadeOnDelete();
            $t->string('kind')->default('report'); // report | resolution_proof
            $t->string('path');
            $t->string('mime')->nullable();
            $t->unsignedInteger('size')->nullable();
            $t->timestamps();
        });

        Schema::create('report_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('report_id')->constrained()->cascadeOnDelete();
            $t->string('type');
            $t->string('from_status')->nullable();
            $t->string('to_status')->nullable();
            $t->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $t->string('actor_label')->nullable();
            $t->text('message')->nullable();
            $t->string('visibility')->default('public');
            $t->json('meta')->nullable();
            $t->timestamp('created_at')->nullable()->index();
            $t->index(['report_id', 'created_at']);
        });

        Schema::create('report_supporters', function (Blueprint $t) {
            $t->id();
            $t->foreignId('report_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('fingerprint')->nullable();
            $t->timestamps();
            $t->unique(['report_id', 'user_id']);
            $t->unique(['report_id', 'fingerprint']);
        });

        Schema::create('sla_policies', function (Blueprint $t) {
            $t->id();
            $t->string('type')->nullable(); // null = any type
            $t->string('urgency');
            $t->unsignedInteger('response_hours');
            $t->unsignedInteger('resolve_hours');
            $t->json('escalation')->nullable();
            $t->timestamps();
            $t->unique(['type', 'urgency']);
        });

        Schema::create('reply_templates', function (Blueprint $t) {
            $t->id();
            $t->string('title');
            $t->text('body');
            $t->foreignId('unit_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamps();
        });

        Schema::create('task_tokens', function (Blueprint $t) {
            $t->id();
            $t->foreignId('report_id')->constrained()->cascadeOnDelete();
            $t->string('token', 64)->unique();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->string('assignee_label')->nullable();
            $t->timestamp('expires_at');
            $t->timestamp('started_at')->nullable();
            $t->timestamp('used_at')->nullable();
            $t->timestamps();
        });

        Schema::create('app_notifications', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('report_id')->nullable()->constrained()->cascadeOnDelete();
            $t->string('kind');
            $t->string('title');
            $t->text('body')->nullable();
            $t->timestamp('read_at')->nullable();
            $t->timestamps();
            $t->index(['user_id', 'read_at']);
        });

        Schema::create('insights', function (Blueprint $t) {
            $t->id();
            $t->string('source'); // ai | rules
            $t->string('model')->nullable();
            $t->date('period_start');
            $t->date('period_end');
            $t->json('input');
            $t->json('findings');
            $t->json('digest')->nullable();
            $t->timestamps();
        });

        Schema::create('audit_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('action');
            $t->string('subject_type')->nullable();
            $t->unsignedBigInteger('subject_id')->nullable();
            $t->json('meta')->nullable();
            $t->string('ip', 64)->nullable();
            $t->timestamps();
        });

        Schema::create('telegram_sessions', function (Blueprint $t) {
            $t->id();
            $t->string('chat_id')->unique();
            $t->string('state')->default('idle');
            $t->json('data')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['telegram_sessions', 'audit_logs', 'insights', 'app_notifications', 'task_tokens', 'reply_templates', 'sla_policies', 'report_supporters', 'report_events', 'report_attachments', 'reports', 'admin_services', 'assets', 'rooms', 'floors', 'buildings'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('users', function (Blueprint $t) {
            $t->dropConstrainedForeignId('unit_id');
            $t->dropColumn(['role', 'nim', 'phone', 'telegram_chat_id']);
        });
        Schema::dropIfExists('units');
    }
};
