<?php

namespace App\Http\Controllers;

use App\Models\Report;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8'],
            'nim' => ['nullable', 'string', 'max:30'],
        ]);
        $user = User::create($data + ['role' => 'student']);

        return response()->json(['data' => $this->session($user)], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);
        $user = User::where('email', $data['email'])->first();
        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'Email atau kata sandi tidak cocok.']);
        }

        return response()->json(['data' => $this->session($user)]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json(['data' => true]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['data' => self::present($request->user())]);
    }

    public function demoLoginAs(Request $request): JsonResponse
    {
        $data = $request->validate(['role' => ['nullable', 'string'], 'email' => ['nullable', 'email']]);
        $user = isset($data['email'])
            ? User::where('email', $data['email'])->first()
            : User::where('role', $data['role'] ?? 'student')->orderBy('id')->first();
        abort_unless($user, 404, 'Akun demo tidak ditemukan.');

        return response()->json(['data' => $this->session($user)]);
    }

    /** @return array{token:string, user:array<string, mixed>} */
    private function session(User $user): array
    {
        return ['token' => $user->createToken('spa')->plainTextToken, 'user' => self::present($user)];
    }

    /** @return array<string, mixed> */
    public static function present(User $user): array
    {
        $user->loadMissing('unit');
        $confirmed = $user->role === 'student'
            ? Report::where('reporter_id', $user->id)->where('status', 'closed')->where('auto_closed', false)->count()
            : 0;

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'unit_id' => $user->unit_id,
            'unit_name' => $user->unit?->name,
            'nim' => $user->nim,
            'telegram_linked' => filled($user->telegram_chat_id),
            'badges' => array_values(array_filter([
                $confirmed >= 1 ? ['key' => 'kampus_peduli', 'label' => 'Kampus Peduli', 'detail' => "$confirmed laporan valid dan tuntas"] : null,
                $confirmed >= 5 ? ['key' => 'penjaga_kampus', 'label' => 'Penjaga Kampus', 'detail' => '5+ laporan tuntas'] : null,
            ])),
        ];
    }
}
