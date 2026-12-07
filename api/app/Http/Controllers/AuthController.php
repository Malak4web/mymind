<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $validated = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string'
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (!$user || !Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'errors' => ['email' => ['بيانات الاعتماد غير صالحة.']]
            ], 422);
        }

        $user->load('role.permissions');
        $token = $user->createToken('auth-token')->plainTextToken;

        return response()->json([
            'token' => $token,
            'user' => $user
        ]);
    }

    public function profile(Request $request)
    {
        return response()->json($request->user()->load('role.permissions'));
    }

    public function changePassword(Request $request)
    {
        $validated = $request->validate([
            'current_password' => 'required|string',
            'new_password' => 'required|string|min:8|confirmed|different:current_password',
        ], [
            'current_password.required' => 'يرجى إدخال كلمة المرور الحالية.',
            'new_password.required' => 'يرجى إدخال كلمة المرور الجديدة.',
            'new_password.min' => 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف.',
            'new_password.confirmed' => 'تأكيد كلمة المرور الجديدة غير متطابق.',
            'new_password.different' => 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.',
        ]);

        $user = $request->user();

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'كلمة المرور الحالية غير صحيحة.',
                'errors' => ['current_password' => ['كلمة المرور الحالية غير صحيحة.']]
            ], 422);
        }

        $user->password = Hash::make($validated['new_password']);
        $user->save();

        // Revoke all other active sessions/tokens after a password change
        $currentToken = $user->currentAccessToken();
        $currentTokenId = is_object($currentToken) && isset($currentToken->id) ? $currentToken->id : null;
        if ($currentTokenId !== null) {
            $user->tokens()->where('id', '!=', $currentTokenId)->delete();
        } else {
            $user->tokens()->delete();
        }

        return response()->json(['message' => 'تم تغيير كلمة المرور بنجاح.']);
    }

    public function logout(Request $request)
    {
        $token = $request->user()?->currentAccessToken();
        if (is_object($token) && method_exists($token, 'delete')) {
            $token->delete();
        }
        return response()->json(['message' => 'تم تسجيل الخروج بنجاح']);
    }
}
