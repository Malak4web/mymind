<?php

namespace App\Http\Controllers;

use App\Models\SocialAccount;
use App\Models\SocialSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class SocialOAuthController extends Controller
{
    /**
     * Supported platforms
     */
    protected array $supportedPlatforms = ['facebook', 'instagram', 'youtube', 'linkedin'];

    /**
     * Generate the OAuth redirect URL for a given platform.
     * The frontend opens this URL in a popup window.
     */
    public function getRedirectUrl(Request $request, string $platform)
    {
        $user = $this->currentUser($request);
        $this->validatePlatform($platform);

        $setting = SocialSetting::firstOrCreate([
            'user_id' => $user->id,
            'platform' => $platform,
        ]);

        $appId     = $setting->app_id ?: config("services.{$platform}.client_id") ?: env(strtoupper($platform) . '_CLIENT_ID');
        $appSecret = $setting->app_secret ?: config("services.{$platform}.client_secret") ?: env(strtoupper($platform) . '_CLIENT_SECRET');

        if ((!$appId || !$appSecret) && $platform === 'instagram') {
            $fbSetting = SocialSetting::where('user_id', $setting->user_id)->where('platform', 'facebook')->first();
            $appId = $appId ?: ($fbSetting->app_id ?? null) ?: config('services.facebook.client_id') ?: env('FACEBOOK_CLIENT_ID');
            $appSecret = $appSecret ?: ($fbSetting->app_secret ?? null) ?: config('services.facebook.client_secret') ?: env('FACEBOOK_CLIENT_SECRET');
        }

        if (!$appId || !$appSecret) {
            return response()->json([
                'error' => 'missing_credentials',
                'message' => 'يجب إدخال معرّف التطبيق (App ID) والمفتاح السري (App Secret) في إعدادات المنصة أولاً لتسجيل الدخول عبر الـ OAuth الرسمي',
                'settings_required' => true,
            ], 422);
        }

        // Build callback URL
        $callbackUrl = url("/api/social/oauth/{$platform}/callback");

        // Generate state token and store in cache so webhook_verify_token (used for rt: refresh tokens) is never clobbered
        $stateToken = Str::random(40);
        Cache::put("social_oauth_state:{$stateToken}", [
            'user_id' => $user->id,
            'platform' => $platform,
        ], now()->addMinutes(15));

        $redirectUrl = $this->buildOAuthUrl($platform, $appId, $callbackUrl, $stateToken);

        return response()->json([
            'redirect_url' => $redirectUrl,
            'state' => $stateToken,
        ]);
    }

    /**
     * Handle the OAuth callback from the platform.
     * Public endpoint called by the platform redirect in the popup.
     */
    public function handleCallback(Request $request, string $platform)
    {
        $this->validatePlatform($platform);

        $code  = $request->query('code');
        $state = $request->query('state');
        $error = $request->query('error') ?? $request->query('error_description');

        if ($error || !$code) {
            return $this->renderCallbackPage(false, $platform, is_string($error) && $error !== '' ? $error : 'تم إلغاء عملية تسجيل الدخول أو رفض الإذن');
        }

        if (!is_string($state) || trim($state) === '') {
            return $this->renderCallbackPage(false, $platform, 'انتهت صلاحية جلسة تسجيل الدخول أو الرمز غير صحيح');
        }

        // Match state token from cache first, with legacy webhook_verify_token fallback (rejecting rt: refresh tokens)
        $setting = null;
        $cachedState = Cache::pull("social_oauth_state:{$state}");
        if (is_array($cachedState) && ($cachedState['platform'] ?? null) === $platform && !empty($cachedState['user_id'])) {
            $setting = SocialSetting::where('user_id', $cachedState['user_id'])
                ->where('platform', $platform)
                ->first();
        }
        if (!$setting && !str_starts_with($state, 'rt:')) {
            $setting = SocialSetting::where('platform', $platform)
                ->where('webhook_verify_token', $state)
                ->first();
            if ($setting) {
                $setting->update(['webhook_verify_token' => null]);
            }
        }

        if (!$setting) {
            return $this->renderCallbackPage(false, $platform, 'انتهت صلاحية جلسة تسجيل الدخول أو الرمز غير صحيح');
        }

        $callbackUrl = url("/api/social/oauth/{$platform}/callback");

        $appId     = $setting->app_id ?: config("services.{$platform}.client_id") ?: env(strtoupper($platform) . '_CLIENT_ID');
        $appSecret = $setting->app_secret ?: config("services.{$platform}.client_secret") ?: env(strtoupper($platform) . '_CLIENT_SECRET');

        if ((!$appId || !$appSecret) && $platform === 'instagram') {
            $fbSetting = SocialSetting::where('user_id', $setting->user_id)->where('platform', 'facebook')->first();
            $appId = $appId ?: ($fbSetting->app_id ?? null) ?: config('services.facebook.client_id') ?: env('FACEBOOK_CLIENT_ID');
            $appSecret = $appSecret ?: ($fbSetting->app_secret ?? null) ?: config('services.facebook.client_secret') ?: env('FACEBOOK_CLIENT_SECRET');
        }

        // Exchange code for token
        $tokenData = $this->exchangeCodeForToken(
            $platform,
            $code,
            $appId,
            $appSecret,
            $callbackUrl
        );

        if (!$tokenData || isset($tokenData['error'])) {
            $errMsg = $tokenData['error']['message'] ?? $tokenData['error_description'] ?? 'فشل في استلام رمز الوصول من المنصة';
            return $this->renderCallbackPage(false, $platform, $errMsg);
        }

        $accessToken = $tokenData['access_token'] ?? null;
        $refreshToken = $tokenData['refresh_token'] ?? null;

        // Meta returns a short-lived user token (~1-2 hours). Exchange it for a long-lived one
        // (~60 days); Page tokens derived from a long-lived user token do not expire.
        if ($accessToken && in_array($platform, ['facebook', 'instagram'])) {
            $accessToken = $this->exchangeForLongLivedMetaToken($accessToken, $appId, $appSecret) ?? $accessToken;
        }

        if ($accessToken) {
            $existingWebhookToken = $setting->webhook_verify_token;
            $newWebhookToken = $refreshToken
                ? ('rt:' . $refreshToken)
                : (($existingWebhookToken && str_starts_with($existingWebhookToken, 'rt:')) ? $existingWebhookToken : null);

            $setting->update([
                'access_token' => $accessToken,
                'webhook_verify_token' => $newWebhookToken,
                'is_active' => true,
            ]);

            // Facebook page endpoints require a Page Access Token, not the user token.
            $isMeta = in_array($platform, ['facebook', 'instagram'], true);
            $pageTokens = [];
            if ($isMeta) {
                Cache::forget("social_oauth_ig_logged_out:{$setting->user_id}");
                $pageTokens = $this->fetchPageTokenMap($accessToken);

                // Keep shared Meta user token in sync across facebook & instagram settings
                $otherPlatform = $platform === 'facebook' ? 'instagram' : 'facebook';
                $otherSetting = SocialSetting::where('user_id', $setting->user_id)
                    ->where('platform', $otherPlatform)
                    ->first();
                if ($otherSetting) {
                    $otherSetting->update([
                        'access_token' => $accessToken,
                        'is_active' => true,
                    ]);
                }
            }

            // Immediately update all connected accounts for this user & platform (and sibling Meta platform) with the fresh token
            $targetPlatforms = $isMeta ? ['facebook', 'instagram'] : [$platform];
            $existingAccounts = SocialAccount::where('user_id', $setting->user_id)
                ->whereIn('platform', $targetPlatforms)
                ->get();
            foreach ($existingAccounts as $acc) {
                $meta = is_array($acc->metadata) ? $acc->metadata : [];
                if ($refreshToken) {
                    $meta['refresh_token'] = $refreshToken;
                }
                unset($meta['sync_warnings']);

                $newToken = $accessToken;
                if ($acc->platform === 'facebook') {
                    $pt = $pageTokens[(string)$acc->account_id] ?? null;
                    if (!$pt) {
                        try {
                            $ptRes = Http::timeout(10)->get("https://graph.facebook.com/v21.0/{$acc->account_id}", [
                                'access_token' => $accessToken,
                                'fields' => 'access_token',
                            ]);
                            if ($ptRes->ok() && $ptRes->json('access_token')) {
                                $pt = (string)$ptRes->json('access_token');
                            }
                        } catch (\Throwable $e) {}
                    }
                    $newToken = $pt ?: ($acc->access_token ?: $accessToken);
                }

                $acc->update([
                    'access_token' => $newToken,
                    'metadata' => $meta,
                    'status' => 'connected',
                ]);
            }
        }

        return $this->renderCallbackPage(true, $platform);
    }

    /**
     * Check whether a user is currently authenticated with a platform.
     */
    public function checkAuthStatus(Request $request, string $platform)
    {
        $user = $this->currentUser($request);
        $this->validatePlatform($platform);

        $setting = SocialSetting::where('user_id', $user->id)
            ->where('platform', $platform)
            ->first();

        $hasToken    = !empty($setting->access_token ?? null);
        $hasAppCreds = !empty($setting->app_id ?? null) && !empty($setting->app_secret ?? null);

        // If checking Instagram and no direct token, check Facebook token (shared Meta credentials) unless explicitly logged out of Instagram
        if (!$hasToken && $platform === 'instagram' && !Cache::get("social_oauth_ig_logged_out:{$user->id}")) {
            $fbSetting = SocialSetting::where('user_id', $user->id)
                ->where('platform', 'facebook')
                ->first();
            if (!empty($fbSetting->access_token ?? null)) {
                $hasToken = true;
                $hasAppCreds = !empty($fbSetting->app_id ?? null) && !empty($fbSetting->app_secret ?? null);
                $setting = $fbSetting;
            }
        }

        return response()->json([
            'platform' => $platform,
            'is_authenticated' => $hasToken,
            'has_app_credentials' => $hasAppCreds,
            'token_preview' => $hasToken ? substr($setting->access_token, 0, 8) . '...' : null,
        ]);
    }

    /**
     * Fast login / Demo login or manual token submission.
     */
    public function demoLogin(Request $request, string $platform)
    {
        $user = $this->currentUser($request);
        $this->validatePlatform($platform);

        $customToken = $request->input('access_token');
        $token = $customToken ?: ('demo_token_' . Str::random(32));

        $setting = SocialSetting::updateOrCreate(
            ['user_id' => $user->id, 'platform' => $platform],
            [
                'access_token' => $token,
                'is_active' => true,
            ]
        );

        if (in_array($platform, ['facebook', 'instagram'], true)) {
            Cache::forget("social_oauth_ig_logged_out:{$user->id}");
        }

        return response()->json([
            'message' => 'تم تسجيل الدخول بنجاح!',
            'platform' => $platform,
            'is_authenticated' => true,
        ]);
    }

    /**
     * Logout / disconnect from platform.
     */
    public function logout(Request $request, string $platform)
    {
        $user = $this->currentUser($request);
        $this->validatePlatform($platform);

        $setting = SocialSetting::where('user_id', $user->id)
            ->where('platform', $platform)
            ->first();

        $previousToken = $setting?->access_token;

        if ($setting) {
            $setting->update([
                'access_token' => null,
            ]);
        }

        if (in_array($platform, ['facebook', 'instagram'], true)) {
            $otherPlatform = $platform === 'facebook' ? 'instagram' : 'facebook';
            $otherSetting = SocialSetting::where('user_id', $user->id)
                ->where('platform', $otherPlatform)
                ->first();

            if ($otherSetting && $previousToken && $otherSetting->access_token === $previousToken) {
                $otherSetting->update(['access_token' => null]);
            }

            if ($platform === 'instagram') {
                Cache::put("social_oauth_ig_logged_out:{$user->id}", true, now()->addDays(30));
            }
        }

        return response()->json([
            'message' => 'تم تسجيل الخروج من ' . $platform,
            'platform' => $platform,
            'is_authenticated' => false,
        ]);
    }

    /**
     * Fetch available pages/channels.
     * Returns needs_login: true if user is NOT authenticated.
     */
    public function getAvailablePages(Request $request)
    {
        $user     = $this->currentUser($request);
        $platform = $request->query('platform', 'facebook');

        $this->validatePlatform($platform);

        $setting = SocialSetting::where('user_id', $user->id)
            ->where('platform', $platform)
            ->first();

        $accessToken = $setting->access_token ?? null;

        // If checking Instagram and no direct Instagram token exists, fall back to Facebook token unless explicitly logged out
        if (!$accessToken && $platform === 'instagram' && !Cache::get("social_oauth_ig_logged_out:{$user->id}")) {
            $fbSetting = SocialSetting::where('user_id', $user->id)
                ->where('platform', 'facebook')
                ->first();
            $accessToken = $fbSetting->access_token ?? null;
        }

        // If user hasn't logged in on this platform yet:
        if (!$accessToken) {
            return response()->json([
                'error' => 'not_authenticated',
                'message' => 'يجب تسجيل الدخول بالحساب أولاً لعرض الصفحات',
                'needs_login' => true,
                'pages' => [],
            ]);
        }

        $connectedIds = SocialAccount::where('user_id', $user->id)
            ->where('platform', $platform)
            ->pluck('account_id')
            ->toArray();

        $pages = [];

        if (str_starts_with($accessToken, 'demo_token_')) {
            $pages = $this->getMockPagesForUser($platform, $user);
        } else {
            try {
                $pages = $this->fetchPagesFromPlatform($platform, $accessToken, $user);
            } catch (\Throwable $e) {
                Log::warning("Failed to fetch pages from {$platform}: " . $e->getMessage());

                return response()->json([
                    'error' => 'fetch_failed',
                    'message' => 'فشل جلب الصفحات من ' . $platform . '. يرجى إعادة تسجيل الدخول.',
                    'needs_login' => true,
                    'pages' => [],
                ]);
            }
        }

        $authUser = null;
        if (!str_starts_with($accessToken, 'demo_token_')) {
            if ($platform === 'facebook' || $platform === 'instagram') {
                try {
                    $uRes = Http::get('https://graph.facebook.com/v21.0/me', [
                        'access_token' => $accessToken,
                        'fields' => 'id,name,picture{url}',
                    ]);
                    if ($uRes->ok()) {
                        $authUser = [
                            'id' => $uRes->json('id'),
                            'name' => $uRes->json('name'),
                            'avatar' => $uRes->json('picture.data.url'),
                        ];
                    }
                } catch (\Throwable $e) {}
            }
        }

        foreach ($pages as &$p) {
            $p['is_connected'] = in_array($p['account_id'], $connectedIds);
        }

        return response()->json([
            'error' => null,
            'needs_login' => false,
            'auth_user' => $authUser,
            'pages' => $pages,
        ]);
    }

    // ==========================================
    // Private Helpers
    // ==========================================

    private function validatePlatform(string $platform): void
    {
        if (!in_array($platform, $this->supportedPlatforms)) {
            abort(422, 'منصة غير مدعومة');
        }
    }

    private function buildOAuthUrl(string $platform, string $appId, string $callbackUrl, string $state): string
    {
        switch ($platform) {
            case 'facebook':
            case 'instagram':
                return 'https://www.facebook.com/v21.0/dialog/oauth?' . http_build_query([
                    'client_id'     => $appId,
                    'redirect_uri'  => $callbackUrl,
                    'state'         => $state,
                    'scope'         => 'public_profile,pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_posts,pages_manage_metadata,read_insights,instagram_basic,instagram_content_publish,instagram_manage_insights,business_management',
                    'response_type' => 'code',
                    'auth_type'     => 'rerequest',
                ]);

            case 'youtube':
                return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
                    'client_id'     => $appId,
                    'redirect_uri'  => $callbackUrl,
                    'state'         => $state,
                    'scope'         => 'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload',
                    'response_type' => 'code',
                    'access_type'   => 'offline',
                    'prompt'        => 'consent',
                ]);

            case 'linkedin':
                return 'https://www.linkedin.com/oauth/v2/authorization?' . http_build_query([
                    'client_id'     => $appId,
                    'redirect_uri'  => $callbackUrl,
                    'state'         => $state,
                    'scope'         => 'r_liteprofile r_organization_social w_organization_social rw_organization_admin',
                    'response_type' => 'code',
                ]);

            default:
                abort(422, 'منصة غير مدعومة');
        }
    }

    private function exchangeCodeForToken(string $platform, string $code, string $appId, string $appSecret, string $callbackUrl): ?array
    {
        try {
            switch ($platform) {
                case 'facebook':
                case 'instagram':
                    $response = Http::get('https://graph.facebook.com/v21.0/oauth/access_token', [
                        'client_id'     => $appId,
                        'client_secret' => $appSecret,
                        'redirect_uri'  => $callbackUrl,
                        'code'          => $code,
                    ]);
                    return $response->json();

                case 'youtube':
                    $response = Http::asForm()->post('https://oauth2.googleapis.com/token', [
                        'client_id'     => $appId,
                        'client_secret' => $appSecret,
                        'redirect_uri'  => $callbackUrl,
                        'code'          => $code,
                        'grant_type'    => 'authorization_code',
                    ]);
                    return $response->json();

                case 'linkedin':
                    $response = Http::asForm()->post('https://www.linkedin.com/oauth/v2/accessToken', [
                        'client_id'     => $appId,
                        'client_secret' => $appSecret,
                        'redirect_uri'  => $callbackUrl,
                        'code'          => $code,
                        'grant_type'    => 'authorization_code',
                    ]);
                    return $response->json();
            }
        } catch (\Throwable $e) {
            Log::error("OAuth token exchange failed for {$platform}: " . $e->getMessage());
            return ['error' => ['message' => $e->getMessage()]];
        }

        return null;
    }

    /**
     * Exchange a short-lived Meta user token for a long-lived (~60 day) token.
     */
    private function exchangeForLongLivedMetaToken(string $shortToken, ?string $appId, ?string $appSecret): ?string
    {
        if (!$appId || !$appSecret) {
            return null;
        }
        try {
            $res = Http::timeout(15)->get('https://graph.facebook.com/v21.0/oauth/access_token', [
                'grant_type'        => 'fb_exchange_token',
                'client_id'         => $appId,
                'client_secret'     => $appSecret,
                'fb_exchange_token' => $shortToken,
            ]);
            if ($res->ok() && $res->json('access_token')) {
                return (string)$res->json('access_token');
            }
            Log::warning('Meta long-lived token exchange failed: ' . ($res->json('error.message') ?? $res->status()));
        } catch (\Throwable $e) {
            Log::warning('Meta long-lived token exchange error: ' . $e->getMessage());
        }
        return null;
    }

    /**
     * Map of page_id => Page Access Token for every page the user token can manage.
     */
    private function fetchPageTokenMap(string $userToken): array
    {
        $map = [];
        try {
            $url = 'https://graph.facebook.com/v21.0/me/accounts';
            $params = ['access_token' => $userToken, 'fields' => 'id,access_token', 'limit' => 100];
            $guard = 5;
            while ($url && $guard-- > 0) {
                $res = Http::timeout(15)->get($url, $params);
                if (!$res->ok()) {
                    break;
                }
                foreach ($res->json('data', []) as $p) {
                    if (!empty($p['id']) && !empty($p['access_token'])) {
                        $map[(string)$p['id']] = (string)$p['access_token'];
                    }
                }
                $url = $res->json('paging.next');
                $params = [];
            }
        } catch (\Throwable $e) {
            Log::info('fetchPageTokenMap notice: ' . $e->getMessage());
        }
        return $map;
    }

    private function fetchPagesFromPlatform(string $platform, string $accessToken, $user): array
    {
        switch ($platform) {
            case 'facebook':
                return $this->fetchFacebookPages($accessToken, $user);

            case 'instagram':
                return $this->fetchInstagramAccounts($accessToken, $user);

            case 'youtube':
                return $this->fetchYouTubeChannels($accessToken, $user);

            case 'linkedin':
                return $this->fetchLinkedInOrganizations($accessToken);

            default:
                return [];
        }
    }

    private function fetchFacebookPages(string $accessToken, $user = null): array
    {
        $pagesById = [];

        // 1. Fetch direct accounts from /me/accounts (with limit=100 and pagination)
        try {
            $url = 'https://graph.facebook.com/v21.0/me/accounts';
            $params = [
                'access_token' => $accessToken,
                'fields'       => 'id,name,username,picture{url},category,fan_count,access_token',
                'limit'        => 100,
            ];

            $maxPages = 5;
            while ($url && $maxPages-- > 0) {
                $response = Http::timeout(15)->get($url, $params);
                if (!$response->ok()) {
                    break;
                }
                $data = $response->json('data', []);
                foreach ($data as $page) {
                    $pid = (string)($page['id'] ?? '');
                    if ($pid) {
                        $pagesById[$pid] = $page;
                    }
                }
                $url = $response->json('paging.next');
                $params = [];
            }
        } catch (\Throwable $e) {
            Log::warning('Facebook /me/accounts fetch error: ' . $e->getMessage());
        }

        // 2. Discover ALL authorized pages from debug_token granular_scopes (covers New Pages Experience & Business Assets)
        try {
            $appId = null;
            $appSecret = null;
            if ($user) {
                $setting = SocialSetting::where('user_id', $user->id)->where('platform', 'facebook')->first();
                $appId = $setting->app_id ?? null;
                $appSecret = $setting->app_secret ?? null;
            }
            $appId = $appId ?: config('services.facebook.client_id') ?: env('FACEBOOK_APP_ID') ?: env('FACEBOOK_CLIENT_ID');
            $appSecret = $appSecret ?: config('services.facebook.client_secret') ?: env('FACEBOOK_APP_SECRET') ?: env('FACEBOOK_CLIENT_SECRET');

            if ($appId && $appSecret) {
                $debugRes = Http::timeout(15)->get('https://graph.facebook.com/v21.0/debug_token', [
                    'input_token'  => $accessToken,
                    'access_token' => "{$appId}|{$appSecret}",
                ]);

                if ($debugRes->ok()) {
                    $granular = $debugRes->json('data.granular_scopes', []);
                    $targetIds = [];
                    foreach ($granular as $g) {
                        if (in_array($g['scope'] ?? '', ['pages_show_list', 'pages_manage_posts', 'pages_read_engagement'])) {
                            foreach ($g['target_ids'] ?? [] as $tid) {
                                $targetIds[(string)$tid] = true;
                            }
                        }
                    }

                    $missingIds = array_diff(array_keys($targetIds), array_keys($pagesById));
                    if (!empty($missingIds)) {
                        foreach (array_chunk($missingIds, 50) as $chunk) {
                            $multiRes = Http::timeout(20)->get('https://graph.facebook.com/v21.0/', [
                                'ids'          => implode(',', $chunk),
                                'fields'       => 'id,name,username,picture{url},category,fan_count,access_token',
                                'access_token' => $accessToken,
                            ]);

                            if ($multiRes->ok()) {
                                $multiData = $multiRes->json();
                                foreach ($multiData as $id => $pageData) {
                                    if (is_array($pageData) && !empty($pageData['id']) && empty($pageData['error'])) {
                                        $pagesById[(string)$pageData['id']] = $pageData;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch (\Throwable $e) {
            Log::info('Facebook granular scopes inspection: ' . $e->getMessage());
        }

        // 3. Check Meta Business accounts (owned or client pages)
        try {
            $bizRes = Http::timeout(15)->get('https://graph.facebook.com/v21.0/me/businesses', [
                'access_token' => $accessToken,
                'fields'       => 'id,name,client_pages{id,name,username,picture{url},category,fan_count,access_token},owned_pages{id,name,username,picture{url},category,fan_count,access_token}',
            ]);
            if ($bizRes->ok()) {
                foreach ($bizRes->json('data', []) as $biz) {
                    $clientPages = $biz['client_pages']['data'] ?? [];
                    $ownedPages  = $biz['owned_pages']['data'] ?? [];
                    foreach (array_merge($clientPages, $ownedPages) as $bp) {
                        $bpid = (string)($bp['id'] ?? '');
                        if ($bpid && !isset($pagesById[$bpid])) {
                            $pagesById[$bpid] = $bp;
                        }
                    }
                }
            }
        } catch (\Throwable $e) {
            Log::info('Facebook businesses check: ' . $e->getMessage());
        }

        return array_values(array_map(function ($page) {
            $avatarUrl = '';
            if (isset($page['picture']['data']['url'])) {
                $avatarUrl = $page['picture']['data']['url'];
            } elseif (is_string($page['picture'] ?? null)) {
                $avatarUrl = $page['picture'];
            }

            return [
                'account_id'        => (string)$page['id'],
                'account_name'      => $page['name'] ?? '',
                'account_username'  => $page['username'] ?? '',
                'avatar_url'        => $avatarUrl,
                'category'          => $page['category'] ?? 'صفحة فيسبوك',
                'followers_count'   => (int)($page['followers_count'] ?? $page['fan_count'] ?? 0),
                'page_access_token' => $page['access_token'] ?? null,
            ];
        }, $pagesById));
    }

    private function fetchInstagramAccounts(string $accessToken, $user = null): array
    {
        $accountsById = [];

        // 1. Fetch Facebook pages to find linked instagram_business_account
        $fbPages = $this->fetchFacebookPages($accessToken, $user);

        $pageIds = array_column($fbPages, 'account_id');
        $pageTokensById = [];
        foreach ($fbPages as $fp) {
            if (!empty($fp['page_access_token'])) {
                $pageTokensById[$fp['account_id']] = $fp['page_access_token'];
            }
        }

        if (!empty($pageIds)) {
            foreach (array_chunk($pageIds, 50) as $chunk) {
                try {
                    $igRes = Http::timeout(20)->get('https://graph.facebook.com/v21.0/', [
                        'ids'          => implode(',', $chunk),
                        'fields'       => 'id,name,access_token,instagram_business_account{id,name,username,profile_picture_url,followers_count,biography}',
                        'access_token' => $accessToken,
                    ]);

                    if ($igRes->ok()) {
                        foreach ($igRes->json() as $pid => $pData) {
                            if (!empty($pData['instagram_business_account']) && empty($pData['instagram_business_account']['error'])) {
                                $ig = $pData['instagram_business_account'];
                                $igId = (string)($ig['id'] ?? '');
                                if ($igId && !isset($accountsById[$igId])) {
                                    $accountsById[$igId] = [
                                        'account_id'        => $igId,
                                        'account_name'      => $ig['name'] ?? $ig['username'] ?? $pData['name'] ?? 'Instagram Account',
                                        'account_username'  => $ig['username'] ?? '',
                                        'avatar_url'        => $ig['profile_picture_url'] ?? '',
                                        'category'          => 'حساب أعمال إنستجرام',
                                        'followers_count'   => (int)($ig['followers_count'] ?? 0),
                                        'page_access_token' => $pData['access_token'] ?? $pageTokensById[$pid] ?? $accessToken,
                                        'page_id'           => (string)$pid,
                                    ];
                                }
                            }
                        }
                    }
                } catch (\Throwable $e) {
                    Log::warning('IG fetch via page IDs failed: ' . $e->getMessage());
                }
            }
        }

        // 2. Check debug_token granular scopes for direct instagram_basic target_ids
        try {
            $appId = null;
            $appSecret = null;
            if ($user) {
                $setting = SocialSetting::where('user_id', $user->id)->where('platform', 'facebook')->first();
                $appId = $setting->app_id ?? null;
                $appSecret = $setting->app_secret ?? null;
            }
            $appId = $appId ?: config('services.facebook.client_id') ?: env('FACEBOOK_APP_ID') ?: env('FACEBOOK_CLIENT_ID');
            $appSecret = $appSecret ?: config('services.facebook.client_secret') ?: env('FACEBOOK_APP_SECRET') ?: env('FACEBOOK_CLIENT_SECRET');

            if ($appId && $appSecret) {
                $debugRes = Http::timeout(15)->get('https://graph.facebook.com/v21.0/debug_token', [
                    'input_token'  => $accessToken,
                    'access_token' => "{$appId}|{$appSecret}",
                ]);

                if ($debugRes->ok()) {
                    $granular = $debugRes->json('data.granular_scopes', []);
                    $igTargetIds = [];
                    foreach ($granular as $g) {
                        if (($g['scope'] ?? '') === 'instagram_basic') {
                            foreach ($g['target_ids'] ?? [] as $tid) {
                                $igTargetIds[] = (string)$tid;
                            }
                        }
                    }

                    $missingIgIds = array_diff($igTargetIds, array_keys($accountsById));
                    if (!empty($missingIgIds)) {
                        foreach (array_chunk($missingIgIds, 50) as $chunk) {
                            $multiIg = Http::timeout(20)->get('https://graph.facebook.com/v21.0/', [
                                'ids'          => implode(',', $chunk),
                                'fields'       => 'id,name,username,profile_picture_url,followers_count,biography',
                                'access_token' => $accessToken,
                            ]);

                            if ($multiIg->ok()) {
                                foreach ($multiIg->json() as $igId => $igData) {
                                    if (is_array($igData) && !empty($igData['id']) && empty($igData['error']) && !isset($accountsById[(string)$igId])) {
                                        $accountsById[(string)$igId] = [
                                            'account_id'        => (string)$igId,
                                            'account_name'      => $igData['name'] ?? $igData['username'] ?? 'Instagram Business',
                                            'account_username'  => $igData['username'] ?? '',
                                            'avatar_url'        => $igData['profile_picture_url'] ?? '',
                                            'category'          => 'حساب أعمال إنستجرام',
                                            'followers_count'   => (int)($igData['followers_count'] ?? 0),
                                            'page_access_token' => $accessToken,
                                        ];
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } catch (\Throwable $e) {
            Log::info('IG direct inspection failed: ' . $e->getMessage());
        }

        return array_values($accountsById);
    }

    private function fetchYouTubeChannels(string $accessToken, $user = null): array
    {
        $response = Http::withHeaders([
            'Authorization' => "Bearer {$accessToken}",
        ])->get('https://www.googleapis.com/youtube/v3/channels', [
            'part' => 'snippet,contentDetails,statistics',
            'mine' => 'true',
        ]);

        if (($response->status() === 401 || $response->status() === 403) && $user) {
            $setting = SocialSetting::where('user_id', $user->id)->where('platform', 'youtube')->first();
            $refreshToken = null;
            if (!empty($setting->webhook_verify_token) && str_starts_with($setting->webhook_verify_token, 'rt:')) {
                $refreshToken = substr($setting->webhook_verify_token, 3);
            }
            if (!$refreshToken) {
                $accWithRt = SocialAccount::where('user_id', $user->id)->where('platform', 'youtube')->get();
                foreach ($accWithRt as $acc) {
                    if (!empty($acc->metadata['refresh_token'])) {
                        $refreshToken = $acc->metadata['refresh_token'];
                        break;
                    }
                }
            }
            $appId = ($setting->app_id ?? null) ?: config('services.youtube.client_id') ?: env('YOUTUBE_CLIENT_ID');
            $appSecret = ($setting->app_secret ?? null) ?: config('services.youtube.client_secret') ?: env('YOUTUBE_CLIENT_SECRET');
            if ($refreshToken && $appId && $appSecret) {
                $tokenRes = Http::asForm()->post('https://oauth2.googleapis.com/token', [
                    'client_id'     => $appId,
                    'client_secret' => $appSecret,
                    'refresh_token' => $refreshToken,
                    'grant_type'    => 'refresh_token',
                ]);
                if ($tokenRes->ok() && !empty($tokenRes->json('access_token'))) {
                    $accessToken = $tokenRes->json('access_token');
                    if ($setting) {
                        $setting->update(['access_token' => $accessToken]);
                    }
                    SocialAccount::where('user_id', $user->id)
                        ->where('platform', 'youtube')
                        ->update(['access_token' => $accessToken]);
                    $response = Http::withHeaders([
                        'Authorization' => "Bearer {$accessToken}",
                    ])->get('https://www.googleapis.com/youtube/v3/channels', [
                        'part' => 'snippet,contentDetails,statistics',
                        'mine' => 'true',
                    ]);
                }
            }
        }

        if (!$response->ok()) {
            throw new \RuntimeException('YouTube API error: ' . $response->body());
        }

        $items = $response->json('items', []);

        return array_map(function ($channel) use ($accessToken) {
            $snippet = $channel['snippet'] ?? [];
            $stats   = $channel['statistics'] ?? [];
            $contentDetails = $channel['contentDetails'] ?? [];

            return [
                'account_id'          => (string)$channel['id'],
                'account_name'        => $snippet['title'] ?? '',
                'account_username'    => $snippet['customUrl'] ?? '',
                'avatar_url'          => $snippet['thumbnails']['default']['url'] ?? '',
                'category'            => 'قناة يوتيوب',
                'followers_count'     => (int)($stats['subscriberCount'] ?? 0),
                'page_access_token'   => $accessToken,
                'uploads_playlist_id' => $contentDetails['relatedPlaylists']['uploads'] ?? null,
            ];
        }, $items);
    }

    private function fetchLinkedInOrganizations(string $accessToken): array
    {
        $response = Http::withHeaders([
            'Authorization' => "Bearer {$accessToken}",
            'X-Restli-Protocol-Version' => '2.0.0',
        ])->get('https://api.linkedin.com/v2/organizationAcls', [
            'q'          => 'roleAssignee',
            'role'       => 'ADMINISTRATOR',
            'projection' => '(elements*(organization~(id,localizedName,vanityName,logoV2(original~:playableStreams))))',
        ]);

        if (!$response->ok()) {
            throw new \RuntimeException('LinkedIn API error: ' . $response->body());
        }

        $elements = $response->json('elements', []);
        $orgs     = [];

        foreach ($elements as $el) {
            $org = $el['organization~'] ?? [];
            if (!empty($org)) {
                $logoUrl = '';
                if (!empty($org['logoV2']['original~']['elements'][0]['identifiers'][0]['identifier'])) {
                    $logoUrl = $org['logoV2']['original~']['elements'][0]['identifiers'][0]['identifier'];
                }

                $orgs[] = [
                    'account_id'        => (string)($org['id'] ?? ''),
                    'account_name'      => $org['localizedName'] ?? '',
                    'account_username'  => $org['vanityName'] ?? '',
                    'avatar_url'        => $logoUrl,
                    'category'          => 'صفحة شركة / منظمة',
                    'followers_count'   => 0,
                    'page_access_token' => $accessToken,
                ];
            }
        }

        return $orgs;
    }

    private function getMockPagesForUser(string $platform, $user): array
    {
        $slug = Str::slug($user->name, '_');
        switch ($platform) {
            case 'facebook':
                return [
                    [
                        'account_id' => 'fb_' . $user->id . '_page_1',
                        'account_name' => $user->name . ' - الصفحة الرسمية',
                        'account_username' => 'official_' . $slug,
                        'avatar_url' => 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=100&auto=format&fit=crop&q=60',
                        'category' => 'صفحة أعمال / شركة',
                        'followers_count' => 12450,
                    ],
                    [
                        'account_id' => 'fb_' . $user->id . '_page_2',
                        'account_name' => 'مجتمع ' . $user->name,
                        'account_username' => 'community_' . $slug,
                        'avatar_url' => 'https://images.unsplash.com/photo-1557683316-973673baf926?w=100&auto=format&fit=crop&q=60',
                        'category' => 'مجتمع وتقنية',
                        'followers_count' => 3800,
                    ],
                ];
            case 'instagram':
                return [
                    [
                        'account_id' => 'ig_' . $user->id . '_biz_1',
                        'account_name' => $user->name . ' (Business)',
                        'account_username' => $slug . '_biz',
                        'avatar_url' => 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=100&auto=format&fit=crop&q=60',
                        'category' => 'حساب أعمال إنستجرام',
                        'followers_count' => 28900,
                    ],
                ];
            case 'youtube':
                return [
                    [
                        'account_id' => 'yt_' . $user->id . '_chan_1',
                        'account_name' => 'قناة ' . $user->name . ' الرسمية',
                        'account_username' => '@' . Str::slug($user->name, ''),
                        'avatar_url' => 'https://images.unsplash.com/photo-1611162616475-46b635cb6868?w=100&auto=format&fit=crop&q=60',
                        'category' => 'قناة تقنية وتعليمية',
                        'followers_count' => 9500,
                    ],
                ];
            case 'linkedin':
                return [
                    [
                        'account_id' => 'li_' . $user->id . '_org_1',
                        'account_name' => 'شركة ' . $user->name . ' للحلول الذكية',
                        'account_username' => Str::slug($user->name, '-') . '-solutions',
                        'avatar_url' => 'https://images.unsplash.com/photo-1560179707-f14e90ef3623?w=100&auto=format&fit=crop&q=60',
                        'category' => 'صفحة منظمة / شركة',
                        'followers_count' => 7200,
                    ],
                ];
            default:
                return [];
        }
    }

    private function renderCallbackPage(bool $success, string $platform, ?string $errorMessage = null): \Illuminate\Http\Response
    {
        $data = json_encode([
            'type'     => 'social_oauth_callback',
            'success'  => $success,
            'platform' => $platform,
            'error'    => $errorMessage,
        ], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP);

        $statusClass = e($this->getStatusClass($success));
        $statusIcon = e($this->getStatusIcon($success));
        $statusTitle = e($this->getStatusTitle($success, $platform));
        $statusMessage = e($this->getStatusMessage($success, $errorMessage));

        $html = <<<HTML
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <title>ربط الحساب</title>
    <style>
        body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0f172a; text-align: center; direction: rtl; color: #f8fafc; }
        .card { background: #1e293b; border: 1px solid #334155; border-radius: 24px; padding: 2.5rem; box-shadow: 0 10px 30px rgba(0,0,0,.4); max-width: 380px; }
        .success { font-size: 3rem; }
        .error { font-size: 3rem; }
        h2 { margin: 1rem 0 .5rem; font-size: 1.15rem; color: #f8fafc; font-weight: 800; }
        p { color: #94a3b8; font-size: .85rem; margin: 0; line-height: 1.6; }
    </style>
</head>
<body>
    <div class="card">
        <div class="{$statusClass}">{$statusIcon}</div>
        <h2>{$statusTitle}</h2>
        <p>{$statusMessage}</p>
        <div style="margin-top: 1.5rem;">
            <a href="/#social" style="display: inline-block; background: #6366f1; color: white; padding: 0.6rem 1.5rem; border-radius: 12px; font-weight: bold; text-decoration: none; font-size: 0.85rem;">
                العودة إلى لوحة التحكم
            </a>
        </div>
    </div>
    <script>
        try {
            if (window.opener) {
                window.opener.postMessage({$data}, '*');
                setTimeout(function() { window.close(); }, 1800);
            } else {
                setTimeout(function() { window.location.href = '/#social'; }, 2000);
            }
        } catch(e) {
            setTimeout(function() { window.location.href = '/#social'; }, 2500);
        }
    </script>
</body>
</html>
HTML;

        return response($html)->header('Content-Type', 'text/html');
    }

    private function getStatusClass(bool $success): string
    {
        return $success ? 'success' : 'error';
    }

    private function getStatusIcon(bool $success): string
    {
        return $success ? '✅' : '❌';
    }

    private function getStatusTitle(bool $success, string $platform): string
    {
        $names = [
            'facebook'  => 'فيسبوك',
            'instagram' => 'إنستجرام',
            'youtube'   => 'يوتيوب',
            'linkedin'  => 'لينكد إن',
        ];
        $name = $names[$platform] ?? $platform;

        return $success
            ? "تم تسجيل الدخول على {$name} بنجاح!"
            : "تعذر تسجيل الدخول بـ {$name}";
    }

    private function getStatusMessage(bool $success, ?string $error): string
    {
        if ($success) {
            return 'تم التحقق من حسابك بنجاح، سيتم إغلاق النافذة وتحديث صفحاتك...';
        }

        return $error ?: 'حدث خطأ أثناء الاتصال بالمنصة';
    }
}
