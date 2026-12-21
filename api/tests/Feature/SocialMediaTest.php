<?php

namespace Tests\Feature;

use App\Events\DataChanged;
use App\Models\Permission;
use App\Models\Project;
use App\Models\Role;
use App\Models\SocialAccount;
use App\Models\SocialPost;
use App\Models\SocialSetting;
use App\Models\User;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SocialMediaTest extends TestCase
{
    use RefreshDatabase;

    protected User $userA;
    protected User $userB;

    protected function setUp(): void
    {
        parent::setUp();

        $this->userA = User::factory()->create(['name' => 'المستخدم أ', 'email' => 'userA@mymind.com']);
        $this->userB = User::factory()->create(['name' => 'المستخدم ب', 'email' => 'userB@mymind.com']);
    }

    public function test_user_can_connect_and_list_own_social_accounts()
    {
        Sanctum::actingAs($this->userA);

        $response = $this->postJson('/api/social/accounts', [
            'platform' => 'facebook',
            'account_id' => 'fb_page_100',
            'account_name' => 'صفحة فيسبوك أ',
            'account_username' => 'page_a',
            'followers_count' => 1500,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('account_name', 'صفحة فيسبوك أ');

        $list = $this->getJson('/api/social/accounts');

        $list->assertStatus(200)
            ->assertJsonCount(1);
    }

    public function test_strict_isolation_user_b_cannot_see_user_a_accounts()
    {
        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'instagram',
            'account_id' => 'ig_100',
            'account_name' => 'إنستجرام المستخدم أ',
        ]);

        Sanctum::actingAs($this->userB);

        $responseB = $this->getJson('/api/social/accounts');

        $responseB->assertStatus(200)
            ->assertJsonCount(0);
    }

    public function test_user_can_create_and_schedule_post()
    {
        Sanctum::actingAs($this->userA);

        $scheduledTime = now()->addDays(2)->toIso8601String();

        $response = $this->postJson('/api/social/posts', [
            'content' => 'منشور مجدول تجريبي عبر API',
            'platforms' => ['facebook', 'linkedin'],
            'status' => 'scheduled',
            'scheduled_at' => $scheduledTime,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('status', 'scheduled')
            ->assertJsonPath('content', 'منشور مجدول تجريبي عبر API');

        $posts = $this->getJson('/api/social/posts?status=scheduled');

        $posts->assertStatus(200)
            ->assertJsonCount(1);
    }

    public function test_strict_isolation_user_b_cannot_see_user_a_posts()
    {
        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'منشور خاص بالمستخدم أ',
            'platforms' => ['youtube'],
            'status' => 'draft',
        ]);

        Sanctum::actingAs($this->userB);

        $responseB = $this->getJson('/api/social/posts');

        $responseB->assertStatus(200)
            ->assertJsonCount(0);
    }

    public function test_strict_isolation_for_social_settings_and_api_keys()
    {
        // User A saves Facebook App credentials
        Sanctum::actingAs($this->userA);

        $saveResponse = $this->postJson('/api/social/settings', [
            'platform' => 'facebook',
            'app_id' => 'app_id_user_a',
            'app_secret' => 'super_secret_user_a',
            'access_token' => 'token_user_a',
        ]);

        $saveResponse->assertStatus(200);

        // User A retrieves settings
        $settingsA = $this->getJson('/api/social/settings');

        $settingsA->assertStatus(200)
            ->assertJsonPath('facebook.app_id', 'app_id_user_a')
            ->assertJsonPath('facebook.app_secret', 'super_secret_user_a');

        // User B retrieves settings -> must be blank / NOT see User A credentials
        Sanctum::actingAs($this->userB);

        $settingsB = $this->getJson('/api/social/settings');

        $settingsB->assertStatus(200)
            ->assertJsonPath('facebook.app_id', '')
            ->assertJsonPath('facebook.app_secret', '');
    }

    public function test_user_must_login_before_discovering_pages()
    {
        Sanctum::actingAs($this->userA);

        // Before logging in on platform -> must return needs_login: true and 0 pages
        $res = $this->getJson('/api/social/available-pages?platform=facebook');
        $res->assertStatus(200)
            ->assertJsonPath('needs_login', true)
            ->assertJsonCount(0, 'pages');

        // Check auth status
        $statusRes = $this->getJson('/api/social/oauth/facebook/status');
        $statusRes->assertStatus(200)
            ->assertJsonPath('is_authenticated', false);

        // Perform login on the platform
        $loginRes = $this->postJson('/api/social/oauth/facebook/demo-login');
        $loginRes->assertStatus(200)
            ->assertJsonPath('is_authenticated', true);

        // Now fetch available Facebook pages -> must return pages
        $resAfter = $this->getJson('/api/social/available-pages?platform=facebook');
        $resAfter->assertStatus(200)
            ->assertJsonPath('needs_login', false)
            ->assertJsonStructure([
                'pages' => [
                    '*' => ['account_id', 'account_name', 'account_username', 'avatar_url', 'category', 'followers_count', 'is_connected']
                ]
            ]);

        $firstPage = $resAfter->json('pages.0');
        $this->assertFalse($firstPage['is_connected']);

        // Connect this discovered page with 1-click
        $connectRes = $this->postJson('/api/social/accounts', [
            'platform' => 'facebook',
            'account_id' => $firstPage['account_id'],
            'account_name' => $firstPage['account_name'],
            'account_username' => $firstPage['account_username'],
            'avatar_url' => $firstPage['avatar_url'],
            'followers_count' => $firstPage['followers_count'],
        ]);
        $connectRes->assertStatus(201);

        // Re-fetch available pages -> is_connected should be true for that page
        $resConnected = $this->getJson('/api/social/available-pages?platform=facebook');
        $resConnected->assertStatus(200);
        $updatedFirstPage = $resConnected->json('pages.0');
        $this->assertTrue($updatedFirstPage['is_connected']);
    }

    public function test_user_can_retrieve_analytics_and_per_page_percentages()
    {
        Sanctum::actingAs($this->userA);

        $acc = SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_anal_1',
            'account_name' => 'صفحة التحليلات',
            'followers_count' => 10000,
        ]);

        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'منشور فيسبوك تحليلي',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_page_anal_1'],
            'status' => 'published',
            'published_at' => now(),
            'metrics' => [
                'likes' => 500,
                'comments' => 100,
                'shares' => 50,
                'views' => 4500,
                'engagement_rate' => 6.5,
            ],
        ]);

        $res = $this->getJson('/api/social/analytics?platform=facebook');

        $res->assertStatus(200)
            ->assertJsonStructure([
                'summary' => [
                    'total_pages',
                    'total_posts',
                    'total_followers',
                    'total_likes',
                    'total_comments',
                    'total_shares',
                    'total_interactions',
                    'average_engagement_rate',
                    'total_reach',
                ],
                'pages' => [
                    '*' => [
                        'account_id',
                        'account_name',
                        'followers_count',
                        'posts_count',
                        'total_likes',
                        'total_comments',
                        'total_shares',
                        'total_interactions',
                        'engagement_rate',
                        'likes_percentage',
                        'comments_percentage',
                        'shares_percentage',
                        'interactions_per_post',
                    ]
                ],
                'posts',
            ]);

        $page = $res->json('pages.0');
        $this->assertEquals('fb_page_anal_1', $page['account_id']);
        $this->assertEquals(650, $page['total_interactions']);
        $this->assertEquals(6.5, $page['engagement_rate']);
        $this->assertGreaterThan(0, $page['likes_percentage']);
    }

    public function test_user_can_sync_external_posts_and_populate_metrics()
    {
        Sanctum::actingAs($this->userA);

        \Illuminate\Support\Facades\Http::fake([
            'https://graph.facebook.com/v21.0/fb_page_sync_1/videos*' => \Illuminate\Support\Facades\Http::response([
                'data' => []
            ], 200),
            'https://graph.facebook.com/v21.0/fb_page_sync_1/video_reels*' => \Illuminate\Support\Facades\Http::response([
                'data' => []
            ], 200),
            'https://graph.facebook.com/v21.0/fb_page_sync_1/scheduled_posts*' => \Illuminate\Support\Facades\Http::response([
                'data' => []
            ], 200),
            'https://graph.facebook.com/v21.0/*' => \Illuminate\Support\Facades\Http::response([
                'data' => [
                    [
                        'id' => 'fb_page_sync_1_post_1001',
                        'message' => 'منشور فيسبوك حقيقي عبر Graph API',
                        'created_time' => now()->subDay()->toIso8601String(),
                        'permalink_url' => 'https://facebook.com/fb_page_sync_1/posts/1001',
                        'shares' => ['count' => 15],
                        'reactions' => ['summary' => ['total_count' => 120]],
                        'comments' => ['summary' => ['total_count' => 30]],
                    ]
                ]
            ], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_sync_1',
            'account_name' => 'صفحة المزامنة',
            'followers_count' => 8000,
            'access_token' => 'real_page_access_token_123',
        ]);

        $res = $this->postJson('/api/social/sync-posts');

        $res->assertStatus(200)
            ->assertJsonPath('synced_accounts', 1)
            ->assertJsonPath('synced_posts', 1);

        $postsRes = $this->getJson('/api/social/posts');
        $postsRes->assertStatus(200);
        $this->assertNotEmpty($postsRes->json());

        $firstPost = $postsRes->json('0');
        $this->assertEquals('منشور فيسبوك حقيقي عبر Graph API', $firstPost['content']);
        $this->assertEquals(120, $firstPost['metrics']['likes']);
        $this->assertEquals(30, $firstPost['metrics']['comments']);
        $this->assertEquals(15, $firstPost['metrics']['shares']);
        $this->assertArrayHasKey('engagement_rate', $firstPost['metrics']);
    }

    public function test_no_fake_sample_posts_are_generated_when_platform_returns_no_posts()
    {
        Sanctum::actingAs($this->userA);

        \Illuminate\Support\Facades\Http::fake([
            'https://graph.facebook.com/v21.0/fb_page_empty_1*' => \Illuminate\Support\Facades\Http::response([
                'data' => []
            ], 200),
            'graph.facebook.com/*' => \Illuminate\Support\Facades\Http::response([
                'data' => []
            ], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_empty_1',
            'account_name' => 'صفحة فارغة بدون منشورات',
            'followers_count' => 1,
            'access_token' => 'real_page_access_token_empty',
        ]);

        $res = $this->postJson('/api/social/sync-posts');

        $res->assertStatus(200)
            ->assertJsonPath('synced_accounts', 1)
            ->assertJsonPath('synced_posts', 0);

        $postsRes = $this->getJson('/api/social/posts');
        $postsRes->assertStatus(200);
        $this->assertEmpty($postsRes->json());
    }

    public function test_user_can_upload_image_for_social_post()
    {
        Sanctum::actingAs($this->userA);
        \Illuminate\Support\Facades\Storage::fake('public');

        $file = \Illuminate\Http\UploadedFile::fake()->image('post_photo.jpg', 600, 600);

        $res = $this->postJson('/api/social/upload-media', [
            'file' => $file,
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('name', 'post_photo.jpg')
            ->assertJsonPath('type', 'image')
            ->assertJsonPath('is_video', false);

        $this->assertNotNull($res->json('url'));
        \Illuminate\Support\Facades\Storage::disk('public')->assertExists($res->json('path'));
    }

    public function test_user_can_upload_video_for_social_post()
    {
        Sanctum::actingAs($this->userA);
        \Illuminate\Support\Facades\Storage::fake('public');

        $file = \Illuminate\Http\UploadedFile::fake()->create('reel_video.mp4', 5000, 'video/mp4');

        $res = $this->postJson('/api/social/upload-media', [
            'file' => $file,
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('name', 'reel_video.mp4')
            ->assertJsonPath('type', 'video')
            ->assertJsonPath('is_video', true);

        $this->assertNotNull($res->json('url'));
        \Illuminate\Support\Facades\Storage::disk('public')->assertExists($res->json('path'));
    }

    public function test_disallowed_media_file_types_are_rejected()
    {
        Sanctum::actingAs($this->userA);
        \Illuminate\Support\Facades\Storage::fake('public');

        $file = \Illuminate\Http\UploadedFile::fake()->create('shell.php', 10, 'text/x-php');

        $res = $this->postJson('/api/social/upload-media', [
            'file' => $file,
        ]);

        $res->assertStatus(422);
    }

    public function test_user_can_sync_youtube_channel_videos_and_metrics()
    {
        Sanctum::actingAs($this->userA);

        \Illuminate\Support\Facades\Http::fake([
            'https://www.googleapis.com/youtube/v3/channels*' => \Illuminate\Support\Facades\Http::response([
                'items' => [
                    [
                        'id' => 'UC_test_channel_123',
                        'snippet' => ['title' => 'قناة يوتيوب تقنية'],
                        'contentDetails' => [
                            'relatedPlaylists' => ['uploads' => 'UU_test_channel_123']
                        ],
                        'statistics' => ['subscriberCount' => '25000']
                    ]
                ]
            ], 200),
            'https://www.googleapis.com/youtube/v3/playlistItems*' => \Illuminate\Support\Facades\Http::response([
                'items' => [
                    [
                        'contentDetails' => ['videoId' => 'vid_yt_2001'],
                        'snippet' => [
                            'title' => 'فيديو شرح النظام الجديد 2026',
                            'description' => 'شرح كامل ومفصل لجميع الميزات الجديدة',
                            'publishedAt' => now()->subHours(5)->toIso8601String(),
                            'thumbnails' => [
                                'high' => ['url' => 'https://i.ytimg.com/vi/vid_yt_2001/hqdefault.jpg']
                            ]
                        ]
                    ]
                ]
            ], 200),
            'https://www.googleapis.com/youtube/v3/videos*' => \Illuminate\Support\Facades\Http::response([
                'items' => [
                    [
                        'id' => 'vid_yt_2001',
                        'snippet' => [
                            'title' => 'فيديو شرح النظام الجديد 2026',
                            'description' => 'شرح كامل ومفصل لجميع الميزات الجديدة',
                            'publishedAt' => now()->subHours(5)->toIso8601String(),
                            'thumbnails' => [
                                'high' => ['url' => 'https://i.ytimg.com/vi/vid_yt_2001/hqdefault.jpg']
                            ]
                        ],
                        'statistics' => [
                            'viewCount' => '15400',
                            'likeCount' => '850',
                            'commentCount' => '95'
                        ]
                    ]
                ]
            ], 200),
            'https://www.googleapis.com/youtube/v3/*' => \Illuminate\Support\Facades\Http::response([
                'items' => []
            ], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'youtube',
            'account_id' => 'UC_test_channel_123',
            'account_name' => 'قناة يوتيوب تقنية',
            'followers_count' => 1000,
            'access_token' => 'real_yt_access_token_xyz',
        ]);

        $res = $this->postJson('/api/social/sync-posts');
        $res->assertStatus(200)
            ->assertJsonPath('synced_accounts', 1)
            ->assertJsonPath('synced_posts', 1);

        $postsRes = $this->getJson('/api/social/posts?platform=youtube');
        $postsRes->assertStatus(200);
        $this->assertCount(1, $postsRes->json());

        $ytPost = $postsRes->json('0');
        $this->assertStringContainsString('فيديو شرح النظام الجديد 2026', $ytPost['content']);
        $this->assertEquals(850, $ytPost['metrics']['likes']);
        $this->assertEquals(95, $ytPost['metrics']['comments']);
        $this->assertEquals(15400, $ytPost['metrics']['views']);
        $this->assertEquals('https://www.youtube.com/watch?v=vid_yt_2001', $ytPost['platform_post_ids']['youtube']['url']);

        // Check analytics for YouTube
        $analRes = $this->getJson('/api/social/analytics?platform=youtube');
        $analRes->assertStatus(200);
        $this->assertEquals(1, $analRes->json('summary.total_pages'));
        $this->assertEquals(1, $analRes->json('summary.total_posts'));
        $this->assertEquals(850, $analRes->json('summary.total_likes'));
    }

    public function test_disconnecting_account_removes_its_posts_and_prevents_orphan_posts()
    {
        Sanctum::actingAs($this->userA);

        $acc = SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_to_delete',
            'account_name' => 'صفحة ستُحذف',
        ]);

        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'منشور على صفحة ستُحذف',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_page_to_delete'],
            'status' => 'published',
            'published_at' => now(),
        ]);

        // Post exists
        $postsBefore = $this->getJson('/api/social/posts');
        $postsBefore->assertStatus(200)
            ->assertJsonCount(1);

        // Delete the account
        $delRes = $this->deleteJson("/api/social/accounts/{$acc->id}");
        $delRes->assertStatus(200);

        // Posts belonging to deleted account must be gone
        $postsAfter = $this->getJson('/api/social/posts');
        $postsAfter->assertStatus(200)
            ->assertJsonCount(0);
    }

    public function test_youtube_refresh_updates_current_numbers_even_when_oauth_token_expired()
    {
        Sanctum::actingAs($this->userA);

        // Simulate expired OAuth token on YouTube account (no API key), falling back to live RSS + InnerTube
        \Illuminate\Support\Facades\Http::fake([
            'googleapis.com/youtube/v3/*' => \Illuminate\Support\Facades\Http::response(['error' => ['code' => 401, 'message' => 'Invalid Credentials']], 401),
            'www.youtube.com/youtubei/v1/browse*' => \Illuminate\Support\Facades\Http::response('"subtitle":{"content":"@tech • 18.5K subscribers"}', 200),
            'www.youtube.com/feeds/videos.xml*' => \Illuminate\Support\Facades\Http::response(<<<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <yt:videoId>vid_yt_2001</yt:videoId>
    <title>فيديو شرح النظام الجديد 2026</title>
    <published>2026-10-30T10:00:00+00:00</published>
    <media:group>
      <media:description>وصف الفيديو</media:description>
      <media:thumbnail url="https://i.ytimg.com/vi/vid_yt_2001/hqdefault.jpg"/>
      <media:community>
        <media:starRating count="900"/>
        <media:statistics views="16000"/>
      </media:community>
    </media:group>
  </entry>
</feed>
XML, 200),
            'www.youtube.com/youtubei/v1/next*' => \Illuminate\Support\Facades\Http::response(
                '{"viewCountNumber":"21500","likeCountIfIndifferentNumber":"1420","contextualInfo":{"runs":[{"text":"165"}]},"subtitle":{"content":"18.5K subscribers"}}',
                200
            ),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'youtube',
            'account_id' => 'UC_test_channel_123',
            'account_name' => 'قناة يوتيوب تقنية',
            'followers_count' => 1000,
            'access_token' => 'expired_ya29_token',
        ]);

        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'فيديو شرح النظام الجديد 2026',
            'platforms' => ['youtube'],
            'account_ids' => ['UC_test_channel_123'],
            'status' => 'published',
            'published_at' => now()->subDay(),
            'platform_post_ids' => [
                'youtube' => [
                    'id' => 'vid_yt_2001',
                    'url' => 'https://www.youtube.com/watch?v=vid_yt_2001',
                ],
            ],
            'metrics' => [
                'likes' => 100,
                'comments' => 10,
                'shares' => 0,
                'views' => 2000,
                'impressions' => 2000,
                'engagement_rate' => 11,
            ],
        ]);

        $res = $this->postJson('/api/social/sync-posts?platform=youtube&account_id=UC_test_channel_123');
        $res->assertStatus(200)
            ->assertJsonPath('synced_accounts', 1)
            ->assertJsonPath('accounts.0.followers_count', 18500);

        $postsRes = $this->getJson('/api/social/posts?platform=youtube');
        $postsRes->assertStatus(200);
        $updatedPost = $postsRes->json('0');
        $this->assertEquals(21500, $updatedPost['metrics']['views']);
        $this->assertEquals(1420, $updatedPost['metrics']['likes']);
        $this->assertEquals(165, $updatedPost['metrics']['comments']);
    }

    public function test_syncing_facebook_and_youtube_imports_scheduled_posts()
    {
        Sanctum::actingAs($this->userA);

        $futureDate = now()->addDays(2)->setMicrosecond(0);

        \Illuminate\Support\Facades\Http::fake([
            // FB scheduled posts: 1 scheduled post
            'graph.facebook.com/v21.0/fb_page_100/scheduled_posts*' => \Illuminate\Support\Facades\Http::response([
                'data' => [
                    [
                        'id' => 'fb_sched_999',
                        'message' => 'منشور مجدول على فيسبوك من المنصة مباشرة',
                        'created_time' => now()->toIso8601String(),
                        'scheduled_publish_time' => $futureDate->timestamp,
                        'full_picture' => 'https://example.com/sched.jpg',
                        'permalink_url' => 'https://facebook.com/fb_sched_999',
                    ],
                ]
            ], 200),
            'graph.facebook.com/v21.0/fb_page_100/published_posts*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
            'graph.facebook.com/v21.0/fb_page_100/posts*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
            'graph.facebook.com/v21.0/fb_page_100/videos*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
            'graph.facebook.com/v21.0/fb_page_100/video_reels*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
            'graph.facebook.com/v21.0/fb_page_100/promotable_posts*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
            'graph.facebook.com/v21.0/fb_page_100*' => \Illuminate\Support\Facades\Http::response(['id' => 'fb_page_100', 'followers_count' => 500], 200),
            'graph.facebook.com/*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_100',
            'account_name' => 'صفحة فيسبوك تجريبية',
            'followers_count' => 500,
            'access_token' => 'real_fb_token_123',
        ]);

        $syncRes = $this->postJson('/api/social/sync-posts?platform=facebook');
        $syncRes->assertStatus(200);

        // Check posts in scheduled tab/filter
        $schedPostsRes = $this->getJson('/api/social/posts?status=scheduled');
        $schedPostsRes->assertStatus(200);
        $this->assertCount(1, $schedPostsRes->json());

        $schedPost = $schedPostsRes->json('0');
        $this->assertEquals('fb_sched_999', $schedPost['platform_post_ids']['facebook']['id']);
        $this->assertEquals('scheduled', $schedPost['status']);
        $this->assertStringContainsString('منشور مجدول على فيسبوك من المنصة مباشرة', $schedPost['content']);
        $this->assertNotNull($schedPost['scheduled_at']);

        // Test YouTube scheduled premiere / video sync
        \Illuminate\Support\Facades\Http::fake([
            'https://www.googleapis.com/youtube/v3/channels*' => \Illuminate\Support\Facades\Http::response([
                'items' => [
                    [
                        'id' => 'UC_sched_yt_1',
                        'contentDetails' => ['relatedPlaylists' => ['uploads' => 'UU_sched_yt_1']],
                        'statistics' => ['subscriberCount' => 1200],
                    ]
                ]
            ], 200),
            'https://www.googleapis.com/youtube/v3/playlistItems*' => \Illuminate\Support\Facades\Http::response([
                'items' => [] // Uploads playlist is empty of scheduled videos
            ], 200),
            'https://www.googleapis.com/youtube/v3/search*eventType=upcoming*' => \Illuminate\Support\Facades\Http::response([
                'items' => [
                    [
                        'id' => ['videoId' => 'yt_sched_vid_777'],
                        'snippet' => [
                            'title' => 'عرض أول مجدول على يوتيوب',
                            'description' => 'شرح مفصل سيتم عرضه قريباً',
                            'publishedAt' => $futureDate->toIso8601String(),
                        ]
                    ]
                ]
            ], 200),
            'https://www.googleapis.com/youtube/v3/videos*' => \Illuminate\Support\Facades\Http::response([
                'items' => [
                    [
                        'id' => 'yt_sched_vid_777',
                        'snippet' => [
                            'title' => 'عرض أول مجدول على يوتيوب',
                            'description' => 'شرح مفصل سيتم عرضه قريباً',
                            'publishedAt' => $futureDate->toIso8601String(),
                        ],
                        'statistics' => ['viewCount' => 0, 'likeCount' => 0, 'commentCount' => 0],
                        'liveStreamingDetails' => [
                            'scheduledStartTime' => $futureDate->toIso8601String(),
                        ],
                        'status' => [
                            'privacyStatus' => 'public',
                            'uploadStatus' => 'uploaded',
                        ]
                    ]
                ]
            ], 200),
            'https://www.googleapis.com/youtube/v3/*' => \Illuminate\Support\Facades\Http::response(['items' => []], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'youtube',
            'account_id' => 'UC_sched_yt_1',
            'account_name' => 'قناة يوتيوب مع فيديوهات مجدولة',
            'followers_count' => 1200,
            'access_token' => 'real_yt_token_sched',
        ]);

        $ytSyncRes = $this->postJson('/api/social/sync-posts?platform=youtube');
        $ytSyncRes->assertStatus(200);

        $schedPostsRes2 = $this->getJson('/api/social/posts?status=scheduled');
        $schedPostsRes2->assertStatus(200);
        $this->assertCount(2, $schedPostsRes2->json());

        $ytSchedPost = collect($schedPostsRes2->json())->firstWhere('platforms.0', 'youtube');
        $this->assertNotNull($ytSchedPost);
        $this->assertEquals('yt_sched_vid_777', $ytSchedPost['platform_post_ids']['youtube']['id']);
        $this->assertEquals('scheduled', $ytSchedPost['status']);
        $this->assertStringContainsString('عرض أول مجدول على يوتيوب', $ytSchedPost['content']);
    }

    public function test_syncing_instagram_reels_populates_exact_views_and_scheduled_posts()
    {
        Sanctum::actingAs($this->userA);

        $futureDate = now()->addDays(1)->setMicrosecond(0);

        \Illuminate\Support\Facades\Http::fake([
            'graph.facebook.com/v21.0/ig_biz_444/media*' => \Illuminate\Support\Facades\Http::response([
                'data' => [
                    [
                        'id' => 'ig_reel_101',
                        'caption' => 'تمرين من البيت هيخسّسك الكرش 🔥',
                        'media_type' => 'VIDEO',
                        'media_product_type' => 'REELS',
                        'media_url' => 'https://example.com/reel101.mp4',
                        'thumbnail_url' => 'https://example.com/reel101.jpg',
                        'permalink' => 'https://www.instagram.com/reel/C101/',
                        'timestamp' => now()->subHours(6)->toIso8601String(),
                        'like_count' => 11,
                        'comments_count' => 3,
                    ],
                ],
            ], 200),
            'graph.facebook.com/v21.0/ig_reel_101/insights*' => \Illuminate\Support\Facades\Http::response([
                'data' => [
                    ['name' => 'views', 'values' => [['value' => 115]]],
                    ['name' => 'reach', 'values' => [['value' => 98]]],
                    ['name' => 'shares', 'values' => [['value' => 7]]],
                    ['name' => 'saved', 'values' => [['value' => 4]]],
                    ['name' => 'total_interactions', 'values' => [['value' => 25]]],
                ],
            ], 200),
            'graph.facebook.com/v21.0/fb_linked_page_1/scheduled_posts*' => \Illuminate\Support\Facades\Http::response([
                'data' => [
                    [
                        'id' => 'ig_meta_sched_55',
                        'message' => 'ريلز مجدول على إنستجرام عبر ميتا',
                        'created_time' => now()->toIso8601String(),
                        'scheduled_publish_time' => $futureDate->timestamp,
                        'full_picture' => 'https://example.com/ig_sched.jpg',
                        'permalink_url' => 'https://instagram.com/p/sched55',
                    ],
                ],
            ], 200),
            'graph.facebook.com/v21.0/ig_biz_444*' => \Illuminate\Support\Facades\Http::response([
                'id' => 'ig_biz_444',
                'username' => 'form_aar',
                'followers_count' => 1000,
                'media_count' => 10,
            ], 200),
            'graph.facebook.com/*' => \Illuminate\Support\Facades\Http::response(['data' => []], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'instagram',
            'account_id' => 'ig_biz_444',
            'account_name' => 'form_aar',
            'account_username' => 'form_aar',
            'followers_count' => 1000,
            'access_token' => 'real_ig_token_444',
            'metadata' => ['page_id' => 'fb_linked_page_1'],
        ]);

        $res = $this->postJson('/api/social/sync-posts?platform=instagram');
        $res->assertStatus(200)
            ->assertJsonPath('synced_accounts', 1)
            ->assertJsonPath('synced_posts', 2);

        $published = $this->getJson('/api/social/posts?platform=instagram&status=published')->json();
        $this->assertCount(1, $published);
        $this->assertEquals(115, $published[0]['metrics']['views']);
        $this->assertEquals(11, $published[0]['metrics']['likes']);
        $this->assertEquals(3, $published[0]['metrics']['comments']);
        $this->assertEquals(7, $published[0]['metrics']['shares']);

        $scheduled = $this->getJson('/api/social/posts?platform=instagram&status=scheduled')->json();
        $this->assertCount(1, $scheduled);
        $this->assertEquals('scheduled', $scheduled[0]['status']);
        $this->assertStringContainsString('ريلز مجدول على إنستجرام عبر ميتا', $scheduled[0]['content']);
    }

    // =========================================================================
    // 1. Broadcast Privacy (DataChanged)
    // =========================================================================

    public function test_data_changed_broadcasts_social_events_only_to_private_user_channel()
    {
        $accEvent = new DataChanged($this->userA->id, 'social_accounts');
        $accChannels = $accEvent->broadcastOn();
        $this->assertCount(1, $accChannels);
        $this->assertInstanceOf(PrivateChannel::class, $accChannels[0]);
        $this->assertEquals('private-user.' . $this->userA->id, $accChannels[0]->name);

        $postEvent = new DataChanged($this->userA->id, 'social_posts');
        $postChannels = $postEvent->broadcastOn();
        $this->assertCount(1, $postChannels);
        $this->assertInstanceOf(PrivateChannel::class, $postChannels[0]);
        $this->assertEquals('private-user.' . $this->userA->id, $postChannels[0]->name);

        Event::fake([DataChanged::class]);
        Sanctum::actingAs($this->userA);

        $this->postJson('/api/social/accounts', [
            'platform' => 'facebook',
            'account_id' => 'fb_priv_1',
            'account_name' => 'صفحة خاصة',
        ])->assertStatus(201);

        Event::assertDispatched(DataChanged::class, function (DataChanged $event) {
            $channels = array_map(fn ($ch) => $ch->name, $event->broadcastOn());
            return $event->type === 'social_accounts'
                && $channels === ['private-user.' . $this->userA->id]
                && !in_array('private-user.' . $this->userB->id, $channels, true);
        });

        Event::assertDispatched(DataChanged::class, function (DataChanged $event) {
            $channels = array_map(fn ($ch) => $ch->name, $event->broadcastOn());
            return $event->type === 'social_posts'
                && $channels === ['private-user.' . $this->userA->id]
                && !in_array('private-user.' . $this->userB->id, $channels, true);
        });
    }

    // =========================================================================
    // 2. OAuth Security, XSS Escaping, Refresh Token & Reconnect Preservation
    // =========================================================================

    public function test_oauth_callback_escapes_xss_in_error_messages()
    {
        $xssPayload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
        $res = $this->get('/api/social/oauth/facebook/callback?error=' . urlencode($xssPayload));

        $res->assertStatus(200);
        $content = $res->getContent();
        $this->assertStringNotContainsString('<script>alert("xss")</script>', $content);
        $this->assertStringNotContainsString('<img src=x onerror=alert(1)>', $content);
        $this->assertStringContainsString('&lt;script&gt;', $content);
    }

    public function test_oauth_callback_rejects_missing_empty_or_rt_prefixed_state()
    {
        SocialSetting::create([
            'user_id' => $this->userA->id,
            'platform' => 'youtube',
            'app_id' => 'yt_app',
            'app_secret' => 'yt_secret',
            'webhook_verify_token' => 'rt:secret_refresh_token_123',
            'is_active' => true,
        ]);

        // Missing state
        $resMissing = $this->get('/api/social/oauth/youtube/callback?code=auth_code_1');
        $resMissing->assertStatus(200);
        $this->assertStringContainsString('"success":false', $resMissing->getContent());

        // Empty state
        $resEmpty = $this->get('/api/social/oauth/youtube/callback?code=auth_code_1&state=');
        $resEmpty->assertStatus(200);
        $this->assertStringContainsString('"success":false', $resEmpty->getContent());

        // rt:-prefixed state must NEVER match webhook_verify_token
        $resRt = $this->get('/api/social/oauth/youtube/callback?code=auth_code_1&state=' . urlencode('rt:secret_refresh_token_123'));
        $resRt->assertStatus(200);
        $this->assertStringContainsString('"success":false', $resRt->getContent());

        // Ensure refresh token in setting was not cleared or abused
        $setting = SocialSetting::where('user_id', $this->userA->id)->where('platform', 'youtube')->first();
        $this->assertNull($setting->access_token);
        $this->assertEquals('rt:secret_refresh_token_123', $setting->webhook_verify_token);
    }

    public function test_saving_settings_and_oauth_redirect_and_reauth_preserve_tokens_and_refresh_token()
    {
        Sanctum::actingAs($this->userA);

        SocialSetting::create([
            'user_id' => $this->userA->id,
            'platform' => 'youtube',
            'app_id' => 'old_yt_app',
            'app_secret' => 'old_yt_secret',
            'api_key' => 'old_api_key',
            'access_token' => 'ya29.existing_access_token',
            'webhook_verify_token' => 'rt:1//preserved_refresh_token',
            'is_active' => true,
        ]);

        // Save only app_id/app_secret/api_key/is_active like Settings.vue does
        $saveRes = $this->postJson('/api/social/settings', [
            'platform' => 'youtube',
            'app_id' => 'new_yt_app',
            'app_secret' => 'new_yt_secret',
            'api_key' => 'new_api_key',
            'is_active' => true,
        ]);
        $saveRes->assertStatus(200);

        $setting = SocialSetting::where('user_id', $this->userA->id)->where('platform', 'youtube')->first();
        $this->assertEquals('ya29.existing_access_token', $setting->access_token);
        $this->assertEquals('rt:1//preserved_refresh_token', $setting->webhook_verify_token);

        // Request OAuth redirect URL -> must NOT overwrite rt: in webhook_verify_token
        $redirectRes = $this->getJson('/api/social/oauth/youtube/redirect');
        $redirectRes->assertStatus(200);
        $state = $redirectRes->json('state');
        $this->assertNotEmpty($state);

        $setting->refresh();
        $this->assertEquals('rt:1//preserved_refresh_token', $setting->webhook_verify_token);

        // Re-auth callback returns new access_token WITHOUT refresh_token -> must preserve existing rt:
        Http::fake([
            'https://oauth2.googleapis.com/token' => Http::response([
                'access_token' => 'ya29.reauthed_token',
                'expires_in' => 3600,
            ], 200),
        ]);

        $cbRes = $this->get('/api/social/oauth/youtube/callback?code=reauth_code&state=' . urlencode($state));
        $cbRes->assertStatus(200);
        $this->assertStringContainsString('"success":true', $cbRes->getContent());

        $setting->refresh();
        $this->assertEquals('ya29.reauthed_token', $setting->access_token);
        $this->assertEquals('rt:1//preserved_refresh_token', $setting->webhook_verify_token);
    }

    public function test_instagram_logout_clears_meta_fallback_so_status_becomes_unauthenticated()
    {
        Sanctum::actingAs($this->userA);

        SocialSetting::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'access_token' => 'shared_meta_token_abc',
            'is_active' => true,
        ]);
        SocialSetting::create([
            'user_id' => $this->userA->id,
            'platform' => 'instagram',
            'access_token' => 'shared_meta_token_abc',
            'is_active' => true,
        ]);

        $this->getJson('/api/social/oauth/instagram/status')
            ->assertStatus(200)
            ->assertJsonPath('is_authenticated', true);

        $this->postJson('/api/social/oauth/instagram/logout')
            ->assertStatus(200);

        $this->getJson('/api/social/oauth/instagram/status')
            ->assertStatus(200)
            ->assertJsonPath('is_authenticated', false);

        $this->getJson('/api/social/available-pages?platform=instagram')
            ->assertStatus(200)
            ->assertJsonPath('needs_login', true);
    }

    public function test_linkedin_available_pages_include_page_access_token()
    {
        Sanctum::actingAs($this->userA);

        SocialSetting::create([
            'user_id' => $this->userA->id,
            'platform' => 'linkedin',
            'access_token' => 'real_li_oauth_token_999',
            'is_active' => true,
        ]);

        Http::fake([
            'https://api.linkedin.com/v2/organizationAcls*' => Http::response([
                'elements' => [
                    [
                        'organization~' => [
                            'id' => '987654',
                            'localizedName' => 'شركة التقنية الحديثة',
                            'vanityName' => 'modern-tech',
                        ],
                    ],
                ],
            ], 200),
        ]);

        $res = $this->getJson('/api/social/available-pages?platform=linkedin');
        $res->assertStatus(200)
            ->assertJsonPath('needs_login', false)
            ->assertJsonPath('pages.0.account_id', '987654')
            ->assertJsonPath('pages.0.page_access_token', 'real_li_oauth_token_999');
    }

    public function test_reconnecting_account_preserves_access_token_metadata_and_project_id()
    {
        Sanctum::actingAs($this->userA);

        $project = Project::create([
            'user_id' => $this->userA->id,
            'name' => 'مشروع البراند',
        ]);

        $existing = SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => $project->id,
            'platform' => 'youtube',
            'account_id' => 'UC_reconnect_1',
            'account_name' => 'الاسم القديم',
            'access_token' => 'existing_secret_yt_token',
            'followers_count' => 1000,
            'metadata' => [
                'refresh_token' => 'rt_keep_me',
                'last_synced_at' => '2026-10-01T00:00:00Z',
            ],
        ]);

        Http::fake([
            'https://www.googleapis.com/*' => Http::response(['items' => []], 200),
            'https://www.youtube.com/*' => Http::response('', 200),
        ]);

        // Reconnect without access_token, metadata, or project_id
        $res = $this->postJson('/api/social/accounts', [
            'platform' => 'youtube',
            'account_id' => 'UC_reconnect_1',
            'account_name' => 'الاسم المحدث',
            'followers_count' => 2500,
        ]);

        $res->assertStatus(201)
            ->assertJsonPath('account_name', 'الاسم المحدث')
            ->assertJsonPath('project_id', $project->id);

        $existing->refresh();
        $this->assertEquals('existing_secret_yt_token', $existing->access_token);
        $this->assertEquals($project->id, $existing->project_id);
        $this->assertEquals('rt_keep_me', $existing->metadata['refresh_token'] ?? null);
        $this->assertEquals('2026-10-01T00:00:00Z', $existing->metadata['last_synced_at'] ?? null);
    }

    // =========================================================================
    // 3. Project <-> Channel Linking, Privacy & Soft Delete Unlinking
    // =========================================================================

    public function test_project_channel_linking_reassigning_unlinking_and_hiding_access_token()
    {
        Sanctum::actingAs($this->userA);

        $projectA = Project::create(['user_id' => $this->userA->id, 'name' => 'مشروع أ', 'icon' => '🚀', 'accent_color' => 'indigo']);
        $projectB = Project::create(['user_id' => $this->userA->id, 'name' => 'مشروع ب', 'icon' => '📱', 'accent_color' => 'rose']);
        $otherUserProject = Project::create(['user_id' => $this->userB->id, 'name' => 'مشروع المستخدم ب']);

        // Connect with project_id = projectA
        $createRes = $this->postJson('/api/social/accounts', [
            'platform' => 'facebook',
            'account_id' => 'fb_link_1',
            'account_name' => 'صفحة قابلة للربط',
            'access_token' => 'top_secret_page_token',
            'project_id' => $projectA->id,
        ]);

        $createRes->assertStatus(201)
            ->assertJsonPath('project_id', $projectA->id)
            ->assertJsonPath('project.id', $projectA->id)
            ->assertJsonPath('project.name', 'مشروع أ')
            ->assertJsonMissing(['access_token' => 'top_secret_page_token']);

        $this->assertArrayNotHasKey('access_token', $createRes->json());
        $accountDbId = $createRes->json('id');

        // GET /api/social/accounts must also hide access_token
        $listRes = $this->getJson('/api/social/accounts');
        $listRes->assertStatus(200);
        $this->assertArrayNotHasKey('access_token', $listRes->json('0'));

        // Reassign to projectB
        $reassignRes = $this->putJson("/api/social/accounts/{$accountDbId}", [
            'project_id' => $projectB->id,
            'account_name' => 'صفحة منقولة لمشروع ب',
        ]);
        $reassignRes->assertStatus(200)
            ->assertJsonPath('project_id', $projectB->id)
            ->assertJsonPath('project.id', $projectB->id)
            ->assertJsonPath('account_name', 'صفحة منقولة لمشروع ب');
        $this->assertArrayNotHasKey('access_token', $reassignRes->json());

        // Unlink (project_id = null)
        $unlinkRes = $this->putJson("/api/social/accounts/{$accountDbId}", [
            'project_id' => null,
        ]);
        $unlinkRes->assertStatus(200)
            ->assertJsonPath('project_id', null)
            ->assertJsonPath('project', null);

        // Attempt to link to another user's project -> 403
        $this->putJson("/api/social/accounts/{$accountDbId}", [
            'project_id' => $otherUserProject->id,
        ])->assertStatus(403);

        $this->postJson('/api/social/accounts', [
            'platform' => 'instagram',
            'account_id' => 'ig_unauth_1',
            'account_name' => 'قناة غير مصرحة',
            'project_id' => $otherUserProject->id,
        ])->assertStatus(403);
    }

    public function test_projects_index_scopes_social_accounts_count_per_user_and_destroy_unlinks_channels()
    {
        $manageProjects = Permission::firstOrCreate(['slug' => 'manage-projects'], ['name' => 'إدارة المشاريع']);
        $role = Role::create(['name' => 'مدير مشاريع', 'description' => 'مدير']);
        $role->permissions()->attach($manageProjects->id);
        $this->userA->update(['role_id' => $role->id]);
        $this->userA->refresh();

        $sharedProject = Project::create(['user_id' => $this->userA->id, 'name' => 'مشروع مشترك']);
        $sharedProject->users()->attach($this->userB->id);

        $accA = SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => $sharedProject->id,
            'platform' => 'facebook',
            'account_id' => 'fb_shared_a',
            'account_name' => 'قناة المستخدم أ',
        ]);

        SocialAccount::create([
            'user_id' => $this->userB->id,
            'project_id' => $sharedProject->id,
            'platform' => 'instagram',
            'account_id' => 'ig_shared_b',
            'account_name' => 'قناة المستخدم ب',
        ]);

        // User A sees social_accounts_count = 1 (only own channel)
        Sanctum::actingAs($this->userA);
        $projResA = $this->getJson('/api/projects');
        $projResA->assertStatus(200);
        $projA = collect($projResA->json())->firstWhere('id', $sharedProject->id);
        $this->assertEquals(1, $projA['social_accounts_count']);

        // User B sees social_accounts_count = 1 (only User B's channel, never User A's)
        Sanctum::actingAs($this->userB);
        $projResB = $this->getJson('/api/projects');
        $projResB->assertStatus(200);
        $projB = collect($projResB->json())->firstWhere('id', $sharedProject->id);
        $this->assertEquals(1, $projB['social_accounts_count']);

        // Soft-deleting the project by User A unlinks all referencing channels
        Sanctum::actingAs($this->userA);
        $this->deleteJson("/api/projects/{$sharedProject->id}")->assertStatus(200);

        $accA->refresh();
        $this->assertNull($accA->project_id);
        $this->assertNull(SocialAccount::where('account_id', 'ig_shared_b')->first()->project_id);
    }

    // =========================================================================
    // 4. Project Filtering on Accounts, Posts, Sync & Separated Analytics
    // =========================================================================

    public function test_project_filtering_on_accounts_posts_and_sync_posts()
    {
        Sanctum::actingAs($this->userA);

        $projA = Project::create(['user_id' => $this->userA->id, 'name' => 'مشروع ألف']);
        $projB = Project::create(['user_id' => $this->userA->id, 'name' => 'مشروع باء']);

        $accA = SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => $projA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_proj_a',
            'account_name' => 'صفحة مشروع أ',
            'followers_count' => 1000,
            'access_token' => 'demo_token_a',
        ]);
        $accB = SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => $projB->id,
            'platform' => 'instagram',
            'account_id' => 'ig_proj_b',
            'account_name' => 'إنستجرام مشروع ب',
            'followers_count' => 2000,
            'access_token' => 'demo_token_b',
        ]);
        $accUnassigned = SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => null,
            'platform' => 'linkedin',
            'account_id' => 'li_unassigned',
            'account_name' => 'لينكدإن مستقل',
            'followers_count' => 500,
            'access_token' => 'demo_token_u',
        ]);

        // Filter accounts by project_id
        $this->getJson("/api/social/accounts?project_id={$projA->id}")
            ->assertStatus(200)
            ->assertJsonCount(1)
            ->assertJsonPath('0.account_id', 'fb_proj_a');

        $this->getJson('/api/social/accounts?project_id=unassigned')
            ->assertStatus(200)
            ->assertJsonCount(1)
            ->assertJsonPath('0.account_id', 'li_unassigned');

        // Create post with project_id and empty account_ids -> auto-resolves ONLY projA channels
        $postARes = $this->postJson('/api/social/posts', [
            'content' => 'منشور خاص بمشروع ألف فقط',
            'platforms' => ['facebook'],
            'account_ids' => [],
            'project_id' => $projA->id,
            'status' => 'draft',
        ]);
        $postARes->assertStatus(201);
        $this->assertEquals(['fb_proj_a'], $postARes->json('account_ids'));

        // Post in projB
        $this->postJson('/api/social/posts', [
            'content' => 'منشور خاص بمشروع باء',
            'platforms' => ['instagram'],
            'account_ids' => ['ig_proj_b'],
            'status' => 'draft',
        ])->assertStatus(201);

        // Unassigned post (empty account_ids, no project_id)
        $this->postJson('/api/social/posts', [
            'content' => 'منشور عام بدون قناة محددة',
            'platforms' => ['linkedin'],
            'account_ids' => [],
            'status' => 'draft',
        ])->assertStatus(201);

        // Filter posts by projA -> only projA post
        $postsA = $this->getJson("/api/social/posts?project_id={$projA->id}");
        $postsA->assertStatus(200)->assertJsonCount(1);
        $this->assertEquals('منشور خاص بمشروع ألف فقط', $postsA->json('0.content'));

        // Filter posts by unassigned -> unassigned post
        $postsUnassigned = $this->getJson('/api/social/posts?project_id=unassigned');
        $postsUnassigned->assertStatus(200)->assertJsonCount(1);
        $this->assertEquals('منشور عام بدون قناة محددة', $postsUnassigned->json('0.content'));

        // Scoped sync-posts by project_id
        $syncRes = $this->postJson('/api/social/sync-posts', [
            'project_id' => $projA->id,
        ]);
        $syncRes->assertStatus(200)
            ->assertJsonPath('synced_accounts', 1);
    }

    public function test_separated_summary_and_analytics_isolate_sibling_pages_and_deduplicate_project_posts()
    {
        Sanctum::actingAs($this->userA);

        $projA = Project::create(['user_id' => $this->userA->id, 'name' => 'مشروع متكامل', 'icon' => '💎', 'accent_color' => 'violet']);

        // Two Facebook pages in the same project (tests zero cross-contamination!)
        SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => $projA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_one',
            'account_name' => 'فيسبوك الأولى',
            'followers_count' => 10000,
        ]);
        SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => $projA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_page_two',
            'account_name' => 'فيسبوك الثانية',
            'followers_count' => 5000,
        ]);
        // One unassigned channel
        SocialAccount::create([
            'user_id' => $this->userA->id,
            'project_id' => null,
            'platform' => 'instagram',
            'account_id' => 'ig_solo',
            'account_name' => 'إنستجرام مستقل',
            'followers_count' => 3000,
        ]);

        // Post exclusively on fb_page_one
        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'منشور الصفحة الأولى فقط',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_page_one'],
            'status' => 'published',
            'published_at' => now(),
            'metrics' => ['likes' => 100, 'comments' => 20, 'shares' => 10, 'views' => 1000, 'engagement_rate' => 1.3],
        ]);

        // Multi-account post shared across fb_page_one and fb_page_two -> must be deduplicated at project level
        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'منشور مشترك للصفحتين',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_page_one', 'fb_page_two'],
            'status' => 'published',
            'published_at' => now(),
            'metrics' => ['likes' => 40, 'comments' => 10, 'shares' => 5, 'views' => 500, 'engagement_rate' => 0.37],
        ]);

        // Unassigned-account post (empty account_ids on instagram)
        SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'منشور بدون حساب محدد',
            'platforms' => ['instagram'],
            'account_ids' => [],
            'status' => 'published',
            'published_at' => now(),
            'metrics' => ['likes' => 60, 'comments' => 5, 'shares' => 2, 'views' => 400, 'engagement_rate' => 2.23],
        ]);

        // 1. Summary check (global + by_project + scoped)
        $summaryRes = $this->getJson('/api/social/summary');
        $summaryRes->assertStatus(200)
            ->assertJsonPath('total_accounts', 3)
            ->assertJsonPath('total_posts', 3);

        $byProject = collect($summaryRes->json('by_project'));
        $projSummary = $byProject->firstWhere('project_id', $projA->id);
        $this->assertNotNull($projSummary);
        $this->assertEquals(2, $projSummary['accounts_count']);
        $this->assertEquals(15000, $projSummary['total_followers']);
        $this->assertEquals(2, $projSummary['total_posts']); // deduplicated!

        $scopedSummary = $this->getJson("/api/social/summary?project_id={$projA->id}");
        $scopedSummary->assertStatus(200)
            ->assertJsonPath('total_accounts', 2)
            ->assertJsonPath('total_posts', 2);

        // 2. Analytics check (zero cross-contamination & project deduplication & unassigned posts)
        $analRes = $this->getJson('/api/social/analytics');
        $analRes->assertStatus(200);

        $pages = collect($analRes->json('pages'));
        $pageOne = $pages->firstWhere('account_id', 'fb_page_one');
        $pageTwo = $pages->firstWhere('account_id', 'fb_page_two');
        $igSolo = $pages->firstWhere('account_id', 'ig_solo');

        // fb_page_one has 2 posts (100+40 = 140 likes); fb_page_two has ONLY 1 post (40 likes, NO cross-contamination from pageOne!)
        $this->assertEquals(2, $pageOne['posts_count']);
        $this->assertEquals(140, $pageOne['total_likes']);
        $this->assertEquals(1, $pageTwo['posts_count']);
        $this->assertEquals(40, $pageTwo['total_likes']);
        // Unassigned-account post is included in ig_solo
        $this->assertEquals(1, $igSolo['posts_count']);
        $this->assertEquals(60, $igSolo['total_likes']);

        $projects = collect($analRes->json('projects'));
        $projAnalytics = $projects->firstWhere('project_id', $projA->id);
        $this->assertNotNull($projAnalytics);
        $this->assertEquals(2, $projAnalytics['channels_count']);
        $this->assertEquals(15000, $projAnalytics['total_followers']);
        $this->assertEquals(2, $projAnalytics['posts_count']); // deduplicated!
        $this->assertEquals(140, $projAnalytics['total_likes']); // 100 + 40, NOT 100 + 40 + 40
    }

    public function test_analytics_returns_refreshed_followers_count_after_sync()
    {
        Sanctum::actingAs($this->userA);

        Http::fake([
            'https://graph.facebook.com/v21.0/fb_sync_refresh*' => Http::response([
                'id' => 'fb_sync_refresh',
                'followers_count' => 9876,
            ], 200),
            'https://graph.facebook.com/*' => Http::response(['data' => []], 200),
        ]);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_sync_refresh',
            'account_name' => 'صفحة متجددة',
            'followers_count' => 100,
            'access_token' => 'real_token_refresh',
        ]);

        $res = $this->getJson('/api/social/analytics?platform=facebook');
        $res->assertStatus(200)
            ->assertJsonPath('pages.0.followers_count', 9876)
            ->assertJsonPath('summary.total_followers', 9876);
        $this->assertNotNull($res->json('pages.0.last_synced_at'));
    }

    // =========================================================================
    // 5. Post Lifecycle, Validation & Real API Failure Semantics
    // =========================================================================

    public function test_update_post_rejects_null_content_and_publishes_with_updated_fields()
    {
        Sanctum::actingAs($this->userA);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_upd_page',
            'account_name' => 'صفحة التحديث',
            'access_token' => 'real_fb_upd_token',
        ]);

        $post = SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'المحتوى القديم',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_upd_page'],
            'status' => 'draft',
        ]);

        // Null content must return 422 instead of SQL NOT NULL crash
        $this->putJson("/api/social/posts/{$post->id}", [
            'content' => null,
        ])->assertStatus(422);

        Http::fake([
            'https://graph.facebook.com/v21.0/fb_upd_page/feed*' => Http::response(['id' => 'fb_upd_post_777'], 200),
        ]);

        // Transitioning status to published with new content must send new content
        $updRes = $this->putJson("/api/social/posts/{$post->id}", [
            'content' => 'المحتوى المحدث للنشر',
            'status' => 'published',
        ]);

        $updRes->assertStatus(200)
            ->assertJsonPath('status', 'published')
            ->assertJsonPath('content', 'المحتوى المحدث للنشر')
            ->assertJsonPath('platform_post_ids.facebook.id', 'fb_upd_post_777');

        Http::assertSent(function ($request) {
            return str_contains($request->url(), '/fb_upd_page/feed')
                && ($request['message'] ?? '') === 'المحتوى المحدث للنشر';
        });
    }

    public function test_real_facebook_publish_failure_marks_post_failed_without_fake_urls()
    {
        Sanctum::actingAs($this->userA);

        SocialAccount::create([
            'user_id' => $this->userA->id,
            'platform' => 'facebook',
            'account_id' => 'fb_fail_page',
            'account_name' => 'صفحة فاشلة',
            'access_token' => 'real_invalid_fb_token',
        ]);

        Http::fake([
            'https://graph.facebook.com/v21.0/fb_fail_page/feed*' => Http::response([
                'error' => ['message' => 'Invalid OAuth access token.', 'code' => 190],
            ], 400),
        ]);

        // 1. Immediate storePost failure
        $storeRes = $this->postJson('/api/social/posts', [
            'content' => 'منشور سيفشل نشره',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_fail_page'],
            'status' => 'published',
        ]);
        $storeRes->assertStatus(201)
            ->assertJsonPath('status', 'failed');
        $this->assertNotEmpty($storeRes->json('error_message'));
        $this->assertEmpty($storeRes->json('platform_post_ids'));

        // 2. publishNow failure returns 422 with { message, post }
        $draft = SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'مسودة ستفشل عند النشر',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_fail_page'],
            'status' => 'draft',
        ]);

        $pubRes = $this->postJson("/api/social/posts/{$draft->id}/publish");
        $pubRes->assertStatus(422)
            ->assertJsonPath('post.status', 'failed');
        $this->assertNotEmpty($pubRes->json('post.error_message'));
        $this->assertEmpty($pubRes->json('post.platform_post_ids'));

        // 3. processDueScheduledPosts marks past-due post as failed instead of fabricating links
        $duePost = SocialPost::create([
            'user_id' => $this->userA->id,
            'content' => 'مجدول فائت الأوان',
            'platforms' => ['facebook'],
            'account_ids' => ['fb_fail_page'],
            'status' => 'scheduled',
            'scheduled_at' => now()->subMinutes(10),
        ]);

        $this->getJson('/api/social/posts')->assertStatus(200);
        $duePost->refresh();
        $this->assertEquals('failed', $duePost->status);
        $this->assertNotEmpty($duePost->error_message);
        $this->assertEmpty($duePost->platform_post_ids);
    }

    public function test_instagram_logout_after_facebook_login_keeps_instagram_unauthenticated(): void
    {
        Sanctum::actingAs($this->userA);

        // User logs in via Facebook only (no separate Instagram SocialSetting row)
        $this->postJson('/api/social/oauth/facebook/demo-login')
            ->assertStatus(200)
            ->assertJsonPath('is_authenticated', true);

        // Instagram falls back to Facebook Meta session initially
        $this->getJson('/api/social/oauth/instagram/status')
            ->assertStatus(200)
            ->assertJsonPath('is_authenticated', true);

        // User explicitly logs out of Instagram
        $this->postJson('/api/social/oauth/instagram/logout')
            ->assertStatus(200)
            ->assertJsonPath('is_authenticated', false);

        // Instagram must remain unauthenticated on subsequent status and available-pages calls
        $this->getJson('/api/social/oauth/instagram/status')
            ->assertStatus(200)
            ->assertJsonPath('is_authenticated', false);

        $this->getJson('/api/social/available-pages?platform=instagram')
            ->assertStatus(200)
            ->assertJsonPath('needs_login', true);
    }
}

