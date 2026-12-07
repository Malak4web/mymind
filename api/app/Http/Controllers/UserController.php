<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class UserController extends Controller
{
    private function authorizeAdmin(Request $request)
    {
        if (!$request->user()->hasPermission('manage-users')) {
            abort(403, 'غير مصرح لك بإجراء هذه العملية.');
        }
    }

    public function index(Request $request)
    {
        $this->authorizeAdmin($request);
        return response()->json(User::with('role')->get());
    }

    public function store(Request $request)
    {
        $this->authorizeAdmin($request);

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8',
            'role_id' => 'required|exists:roles,id'
        ]);

        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => Hash::make($validated['password']),
            'role_id' => $validated['role_id']
        ]);

        return response()->json($user->load('role.permissions'), 201);
    }

    public function update(Request $request, $id)
    {
        $this->authorizeAdmin($request);

        $user = User::findOrFail($id);

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'nullable|email|unique:users,email,' . $id,
            'password' => 'nullable|string|min:8',
            'role_id' => 'required|exists:roles,id'
        ]);

        $isSelf = (int) $user->id === (int) $request->user()->id;
        $roleChanged = (int) $user->role_id !== (int) $validated['role_id'];
        $passwordChanged = !empty($validated['password']);

        if ($isSelf && $roleChanged) {
            return response()->json([
                'error' => 'لا يمكنك تغيير دورك الوظيفي بنفسك أثناء تسجيل الدخول.'
            ], 400);
        }

        $user->name = $validated['name'];
        if (!empty($validated['email'])) {
            $user->email = $validated['email'];
        }
        if ($passwordChanged) {
            $user->password = Hash::make($validated['password']);
        }
        $user->role_id = $validated['role_id'];
        $user->save();

        // Revoke active sessions when password or role changes
        if ($passwordChanged || $roleChanged) {
            if ($isSelf) {
                $currentToken = $request->user()->currentAccessToken();
                $currentTokenId = is_object($currentToken) && isset($currentToken->id) ? $currentToken->id : null;
                if ($currentTokenId !== null) {
                    $user->tokens()->where('id', '!=', $currentTokenId)->delete();
                }
            } else {
                $user->tokens()->delete();
            }
        }

        return response()->json($user->load('role.permissions'));
    }

    public function destroy(Request $request, $id)
    {
        $this->authorizeAdmin($request);

        $user = User::findOrFail($id);
        
        // Prevent deleting oneself
        if ($user->id === $request->user()->id) {
            return response()->json(['error' => 'لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول.'], 400);
        }

        $user->tokens()->delete();
        $user->delete();

        return response()->json(['message' => 'تم حذف المستخدم بنجاح']);
    }

    public function impersonate(Request $request, $id)
    {
        $this->authorizeAdmin($request);

        if ((int) $id === (int) $request->user()->id) {
            return response()->json(['error' => 'لا يمكنك محاكاة الدخول بحسابك الحالي.'], 400);
        }

        $targetUser = User::with('role.permissions')->findOrFail($id);

        // Create Sanctum token for target user
        $token = $targetUser->createToken('impersonated_by_' . $request->user()->id)->plainTextToken;

        return response()->json([
            'message' => 'تم تسجيل الدخول بنجاح كـ ' . $targetUser->name,
            'token' => $token,
            'user' => $targetUser
        ]);
    }
}
