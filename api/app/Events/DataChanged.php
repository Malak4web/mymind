<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

class DataChanged implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public string $type;
    public ?int $projectId;

    /**
     * Create a new event instance.
     *
     * @param int $userId  The user to notify
     * @param string $type The data type that changed (tasks, projects, notifications, etc.)
     * @param int|null $projectId  Optional project context
     */
    public function __construct(
        public int $userId,
        string $type,
        ?int $projectId = null
    ) {
        $this->type = $type;
        $this->projectId = $projectId;
    }

    /**
     * Get the channels the event should broadcast on.
     */
    public function broadcastOn(): array
    {
        // For user-private resources (categories, habits, daily tasks, daily notes, ideas, notifications, challenges, social_accounts, social_posts), only broadcast to the specific user's private channel
        if (in_array($this->type, ['project_categories', 'daily_tasks', 'daily_notes', 'habits', 'ideas', 'notifications', 'challenges', 'social_accounts', 'social_posts'])) {
            return [new PrivateChannel('user.' . $this->userId)];
        }

        // For project-scoped events, only broadcast to the project creator and assigned members
        if ($this->projectId) {
            try {
                $project = \App\Models\Project::with('users')->find($this->projectId);
                if ($project) {
                    $targetUserIds = $project->users->pluck('id')->all();
                    if ($project->user_id && !in_array($project->user_id, $targetUserIds)) {
                        $targetUserIds[] = $project->user_id;
                    }
                    if (!empty($targetUserIds)) {
                        return array_map(fn($id) => new PrivateChannel('user.' . $id), array_unique($targetUserIds));
                    }
                }
            } catch (\Throwable $e) {
                // Fallback to notifying at least the initiating user
            }
        }

        // Get all active user IDs in the application for general system updates
        $allUserIds = \App\Models\User::pluck('id')->toArray();
        if (empty($allUserIds)) {
            $allUserIds = [$this->userId];
        }

        return array_map(fn($id) => new PrivateChannel('user.' . $id), array_unique($allUserIds));
    }

    /**
     * The event's broadcast name.
     */
    public function broadcastAs(): string
    {
        return 'data.changed';
    }

    /**
     * Get the data to broadcast.
     */
    public function broadcastWith(): array
    {
        return [
            'type' => $this->type,
            'projectId' => $this->projectId,
        ];
    }
}
