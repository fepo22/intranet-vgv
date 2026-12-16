<?php
declare(strict_types=1);

namespace Vgv\Intranet\Auth;

final class PasswordVerifier
{
    public static function hashPassword(string $password): string
    {
        return password_hash($password, PASSWORD_DEFAULT);
    }

    public static function verify(string $password, ?string $encodedHash): bool
    {
        if (!is_string($encodedHash) || $encodedHash === '') return false;
        if (str_starts_with($encodedHash, '$')) {
            return password_verify($password, $encodedHash);
        }
        // Hashes scrypt heredados deben migrarse al crear nuevamente el administrador.
        if (str_starts_with($encodedHash, 'scrypt$')) return false;
        return false;
    }
}
