import client from '@/api/client';
import { getLanguage } from '@/i18n/language';
import type {
  AuthRefreshResponse,
  ChangePasswordPayload,
  LoginPayload,
  LoginResponse,
} from '@/types/api';

type AuthMessageResponse = {
  ok?: boolean;
  message?: string;
  reset_url?: string;
  activation_url?: string;
};

type ActivateAccountPayload = {
  token: string;
  password: string;
  confirm_password?: string;
  next?: string;
};

function normalizeUser(input: any, fallbackTenant = '') {
  return {
    email: String(input?.email || input?.username || ''),
    role: String(
      input?.canonical_role || input?.role || input?.user_role || '',
    ),
    tenant: String(input?.tenant || input?.tenant_name || fallbackTenant || ''),
    tenant_display_name: String(input?.tenant_display_name || '').trim() || undefined,
    tenant_id: input?.tenant_id ?? input?.tenantId ?? '',
    name: String(input?.name || input?.full_name || input?.display_name || ''),
  };
}

function normalizeLoginResponse(raw: any, fallbackTenant = ''): LoginResponse {
  const access_token =
    raw?.access_token ||
    raw?.token ||
    raw?.accessToken ||
    raw?.data?.access_token ||
    raw?.data?.token ||
    '';

  const refresh_token =
    raw?.refresh_token ??
    raw?.refreshToken ??
    raw?.data?.refresh_token ??
    raw?.data?.refreshToken ??
    undefined;

  const userSource =
    raw?.user || raw?.data?.user || raw?.profile || raw?.me || raw;
  const user = normalizeUser(userSource, fallbackTenant);

  return {
    access_token: access_token ? String(access_token) : undefined,
    refresh_token: refresh_token ? String(refresh_token) : undefined,
    token: access_token ? String(access_token) : undefined,
    user,
  };
}

export async function login(payload: LoginPayload): Promise<LoginResponse> {
  const raw = await client.post<any>('/auth/login', payload);
  return normalizeLoginResponse(raw, payload.tenant);
}

export function requestLoginCode(email: string) {
  return client.post<{ ok: boolean; challenge_id: string }>(
    '/auth/login-code/request',
    { email },
  );
}

type LoginCodeProof =
  | { challenge_id: string; code: string }
  | { challenge_id: string; selection_token: string; tenant: string };

export async function verifyLoginCode(payload: LoginCodeProof) {
  const raw = await client.post('/auth/login-code/verify', payload);
  return normalizeLoginResponse(raw, 'tenant' in payload ? payload.tenant : '');
}

export type AccessMethod = 'google' | 'passkeys';

export function getAccessMethods() {
  return client.get<{ methods: { type: AccessMethod; label: string }[] }>('/auth/access/methods');
}

export function startAccessSignIn(method: AccessMethod) {
  return client.post<{ state: string; login_path: string }>('/auth/access/start', { method });
}

export async function exchangeAccessSession(payload: { method: AccessMethod; state: string; tenant?: string }) {
  const raw = await client.post('/auth/access/session', payload);
  return normalizeLoginResponse(raw, payload.tenant);
}

export async function getMe() {
  return client.get<any>('/auth/me');
}

export async function refreshSession(
  refreshToken?: string | null,
): Promise<AuthRefreshResponse> {
  const body = refreshToken ? { refresh_token: refreshToken } : {};
  const raw = await client.post<any>('/auth/refresh', body);
  return normalizeLoginResponse(raw) as AuthRefreshResponse;
}

export async function refreshCentralSession(): Promise<AuthRefreshResponse> {
  const raw = await client.post<any>('/auth/refresh', {});
  return normalizeLoginResponse(raw) as AuthRefreshResponse;
}

export async function requestPasswordReset(payload: {
  email: string;
  tenant?: string;
  next?: string;
}) {
  return client.post<AuthMessageResponse>('/auth/forgot-password', {
    email: payload.email,
    tenant: payload.tenant || undefined,
    language: getLanguage(),
    next: payload.next,
  });
}

export async function confirmPasswordReset(payload: {
  token: string;
  password: string;
  confirm_password?: string;
  next?: string;
}) {
  return client.post<AuthMessageResponse>('/auth/reset-password', {
    token: payload.token,
    new_password: payload.password,
    confirm_password: payload.confirm_password,
    language: getLanguage(),
    next: payload.next,
  });
}

export async function changePassword(payload: ChangePasswordPayload) {
  return client.post<any>('/auth/change-password', { ...payload, language: getLanguage() });
}

export async function activateAccount(payload: ActivateAccountPayload) {
  return client.post<AuthMessageResponse>('/auth/activate', {
    token: payload.token,
    new_password: payload.password,
    confirm_password: payload.confirm_password || payload.password,
    language: getLanguage(),
    next: payload.next,
  });
}

export async function validateActivationToken(token: string) {
  return client.get<AuthMessageResponse>(
    `/auth/activate?token=${encodeURIComponent(token)}`,
  );
}

export async function resendActivation(email: string) {
  return client.post<AuthMessageResponse>('/onboarding/resend-activation', {
    email,
    language: getLanguage(),
  });
}

let logoutRequest: Promise<unknown> | null = null;
export function logoutSession() {
  if (!logoutRequest)
    logoutRequest = client.post('/auth/logout', {}).finally(() => {
      logoutRequest = null;
    });
  return logoutRequest;
}
