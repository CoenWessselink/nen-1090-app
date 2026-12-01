export function getPasswordStrength(
  password: string,
): 'Zwak' | 'Redelijk' | 'Sterk' {
  const score = [
    password.length >= 8,
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  if (score >= 4 && password.length >= 12) return 'Sterk';
  if (score >= 2 && password.length >= 8) return 'Redelijk';
  return 'Zwak';
}

export function normalizeAuthRedirectTarget(input?: string | null): string {
  if (!input || typeof input !== 'string') return '/dashboard';
  if (!input.startsWith('/')) return '/dashboard';
  if (input.startsWith('//')) return '/dashboard';
  if (
    Array.from(input).some(
      (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 92,
    ) ||
    /%5c|%0[ad]/i.test(input)
  )
    return '/dashboard';

  const [pathOnly] = input.split(/[?#]/, 1);
  const blocked = new Set([
    '/login',
    '/logout',
    '/forgot-password',
    '/reset-password',
  ]);
  if (blocked.has(pathOnly || '')) return '/dashboard';
  return input;
}

export function getFriendlyAuthErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (!(error instanceof Error)) return fallback;
  const message = (error.message || '').trim();
  if (!message) return fallback;
  if (/tenant header komt niet overeen/i.test(message)) {
    return 'Je sessie hoort bij een andere tenant. Log opnieuw in.';
  }
  if (
    /missing bearer token|invalid token|refresh token revoked|refresh token expired|invalid session/i.test(
      message,
    )
  ) {
    return 'Je sessie is niet meer geldig. Log opnieuw in.';
  }
  if (/ongeldige of verlopen resetlink/i.test(message)) {
    return 'Deze resetlink is ongeldig of verlopen. Vraag een nieuwe resetlink aan.';
  }
  if (/invalid email or password/i.test(message))
    return 'E-mailadres of wachtwoord is onjuist.';
  if (
    /activation.*expired|activation.*invalid|invalid.*activation|invalid or expired/i.test(
      message,
    )
  )
    return 'Deze link is ongeldig of verlopen. Vraag een nieuwe link aan.';
  if (/current password is incorrect/i.test(message))
    return 'Het huidige wachtwoord is onjuist.';
  if (/no access to this tenant/i.test(message))
    return 'Je hebt geen toegang tot deze organisatie.';
  return message;
}
