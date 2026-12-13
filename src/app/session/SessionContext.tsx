import { t, useLanguage } from '@/i18n';
import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ApiError } from '@/api/client';
import { getMe, refreshCentralSession } from '@/api/auth';
import { cookieSessionMarker, useAuthStore } from '@/app/store/auth-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import type { Role, SessionUser } from '@/types/domain';

export type AccessPermission =
  | 'dashboard.read'
  | 'projects.read'
  | 'projects.write'
  | 'projects.invite'
  | 'planning.return'
  | 'dossier.review'
  | 'welds.read'
  | 'welds.write'
  | 'documents.read'
  | 'documents.write'
  | 'settings.read'
  | 'settings.write'
  | 'billing.read'
  | 'billing.manage'
  | 'tenants.read'
  | 'tenants.impersonate';

type SessionContextValue = {
  token: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  tenant: string | undefined;
  role: Role | string | undefined;
  isAuthenticated: boolean;
  isImpersonating: boolean;
  isBootstrapping: boolean;
  sessionError: string | null;
  impersonationTenantName?: string;
  hasRole: (roles: Array<Role | string>) => boolean;
  hasPermission: (permission: AccessPermission) => boolean;
  clearSession: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);
const AUTH_VALIDATE_TTL_MS = 5 * 60 * 1000;

const superadminPermissions: AccessPermission[] = [
  'dossier.review',
  'dashboard.read',
  'projects.read',
  'projects.write',
  'welds.read',
  'welds.write',
  'documents.read',
  'documents.write',
  'settings.read',
  'settings.write',
  'billing.read',
  'billing.manage',
  'tenants.read',
  'tenants.impersonate',
];

const tenantOwnerPermissions: AccessPermission[] = [
  'planning.return',
  'dossier.review',
  'projects.invite',
  'dashboard.read',
  'projects.read',
  'projects.write',
  'welds.read',
  'welds.write',
  'documents.read',
  'documents.write',
  'settings.read',
  'settings.write',
  'billing.read',
  'billing.manage',
];

const tenantAdminPermissions: AccessPermission[] = [
  'planning.return',
  'dossier.review',
  'projects.invite',
  'dashboard.read',
  'projects.read',
  'projects.write',
  'welds.read',
  'welds.write',
  'documents.read',
  'documents.write',
  'settings.read',
  'settings.write',
  'billing.read',
];

const permissionMap: Record<string, AccessPermission[]> = {
  SUPERADMIN: superadminPermissions,
  SUPER_ADMIN: superadminPermissions,
  PLATFORMADMIN: superadminPermissions,
  PLATFORM_ADMIN: superadminPermissions,
  OWNER: tenantOwnerPermissions,
  TENANTOWNER: tenantOwnerPermissions,
  TENANT_OWNER: tenantOwnerPermissions,
  ADMIN: tenantAdminPermissions,
  TENANTADMIN: tenantAdminPermissions,
  TENANT_ADMIN: tenantAdminPermissions,
  TENANTUSER: [
    'planning.return',
    'dashboard.read',
    'projects.read',
    'projects.write',
    'welds.read',
    'welds.write',
    'documents.read',
    'documents.write',
    'settings.read',
  ],
  TENANT_USER: [
    'planning.return',
    'dashboard.read',
    'projects.read',
    'projects.write',
    'welds.read',
    'welds.write',
    'documents.read',
    'documents.write',
    'settings.read',
  ],
  PLANNER: [
    'dashboard.read',
    'projects.read',
    'projects.write',
    'welds.read',
    'welds.write',
    'documents.read',
  ],
  INSPECTOR: [
    'planning.return',
    'dashboard.read',
    'projects.read',
    'welds.read',
    'welds.write',
    'documents.read',
    'documents.write',
  ],
  USER: ['dashboard.read', 'projects.read', 'welds.read', 'documents.read'],
  VIEWER: ['dashboard.read', 'projects.read', 'welds.read', 'documents.read'],
  AUDITOR: [
    'dashboard.read',
    'projects.read',
    'welds.read',
    'documents.read',
    'settings.read',
  ],
  WELDINGCOORDINATOR: [
    'planning.return',
    'dashboard.read', 'projects.read', 'welds.read', 'welds.write',
    'documents.read', 'dossier.review',
  ],
  QC: [
    'planning.return',
    'dossier.review',
    'dashboard.read',
    'projects.read',
    'welds.read',
    'welds.write',
    'documents.read',
    'documents.write',
    'settings.read',
  ],
};

function normalizeRole(role?: string | null): string {
  return String(role || '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
}

function isUnauthorized(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.status === 401 || error.status === 403)
  );
}

function normalizeMeUser(input: Record<string, unknown>): SessionUser {
  return {
    email: String(input?.email || ''),
    tenant: String(input?.tenant || input?.tenant_name || ''),
    tenantDisplayName: String(input?.tenant_display_name || '').trim() || undefined,
    tenantId:
      (input?.tenantId as string | number | undefined) ??
      (input?.tenant_id as string | number | undefined) ??
      '',
    role: String(input?.canonical_role || input?.role || ''),
    name: String(input?.name || ''),
  };
}

function normalizeRefreshUser(input: unknown): SessionUser | null {
  const record =
    input && typeof input === 'object'
      ? (input as Record<string, unknown>)
      : null;
  const rawUser =
    record?.user && typeof record.user === 'object'
      ? (record.user as Record<string, unknown>)
      : null;
  if (!rawUser?.email) return null;
  return {
    email: String(rawUser.email || ''),
    tenant: String(rawUser.tenant || ''),
    tenantDisplayName: String(rawUser.tenant_display_name || '').trim() || undefined,
    tenantId:
      (rawUser.tenant_id as string | number | undefined) ??
      (rawUser.tenantId as string | number | undefined) ??
      '',
    role: String(rawUser.role || rawUser.canonical_role || ''),
    name: String(rawUser.name || ''),
  };
}

export function SessionProvider({ children }: PropsWithChildren) {
  useLanguage();
  const support = useSupportSessionStore((state) => state.session);
  const token = useAuthStore((state) => state.token);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const user = useAuthStore((state) => state.user);
  const impersonation = useAuthStore((state) => state.impersonation);
  const clearSession = useAuthStore((state) => state.clearSession);
  const setSession = useAuthStore((state) => state.setSession);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const lastValidationRef = useRef<{ token: string; timestamp: number } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const lastValidation = lastValidationRef.current;
        const now = Date.now();

        if (
          token &&
          user &&
          lastValidation?.token === token &&
          now - lastValidation.timestamp < AUTH_VALIDATE_TTL_MS
        ) {
          if (!cancelled) setIsBootstrapping(false);
          return;
        }

        if (!cancelled) {
          setIsBootstrapping(true);
          setSessionError(null);
        }

        try {
          const me = await getMe();
          if (!cancelled) {
            const normalizedUser = normalizeMeUser(
              me as Record<string, unknown>,
            );
            if (!normalizedUser.email || !normalizedUser.role)
              throw new ApiError(t("De sessiegegevens zijn onvolledig."), 502);
            lastValidationRef.current = {
              token: cookieSessionMarker,
              timestamp: Date.now(),
            };
            setSession(cookieSessionMarker, normalizedUser, null);
          }
          return;
        } catch (error) {
          if (!isUnauthorized(error)) {
            console.error("Session bootstrap failed", error);
            if (!cancelled)
              setSessionError(
                t("De sessie kan momenteel niet worden gecontroleerd. Probeer het opnieuw."),
              );
            return;
          }
        }

        try {
          const refreshed = await refreshCentralSession();
          const refreshedUser = normalizeRefreshUser(refreshed);
          if (!cancelled && refreshedUser) {
            lastValidationRef.current = {
              token: cookieSessionMarker,
              timestamp: Date.now(),
            };
            setSession(cookieSessionMarker, refreshedUser, null);
            return;
          }
          if (!cancelled) clearSession();
        } catch (refreshError) {
          if (!cancelled) {
            if (!isUnauthorized(refreshError))
              console.error("Session refresh failed", refreshError);
            clearSession();
          }
        }
      } catch (bootstrapError) {
        console.error("Critical bootstrap failure", bootstrapError);
        if (!cancelled) clearSession();
      } finally {
        if (!cancelled) setIsBootstrapping(false);
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [clearSession, setSession, token, user]);

  const effectiveToken = token || null;
  const effectiveRefreshToken = refreshToken || null;
  const effectiveUser = useMemo(
    () =>
      user && support
        ? {
            ...user,
            tenant: support.tenant_name,
            tenantDisplayName: support.tenant_name,
            tenantId: support.tenant_id,
          }
        : user || null,
    [user, support],
  );
  const normalizedRole = normalizeRole(effectiveUser?.role);
  const permissions = useMemo(
    () => permissionMap[normalizedRole] || [],
    [normalizedRole],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      token: effectiveToken,
      refreshToken: effectiveRefreshToken,
      user: effectiveUser,
      tenant: effectiveUser?.tenant,
      role: effectiveUser?.role,
      isAuthenticated: Boolean(
        effectiveUser && effectiveToken && !sessionError,
      ),
      isImpersonating: Boolean(impersonation?.active),
      isBootstrapping,
      sessionError,
      impersonationTenantName: impersonation?.tenantName,
      hasRole: (roles) =>
        roles.length === 0 ||
        roles.some((role) => normalizeRole(String(role)) === normalizedRole),
      hasPermission: (permission) =>
        permissions.includes(permission) &&
        (!support || permission.endsWith('.read')) &&
        (!impersonation?.active || (permission !== 'projects.invite' && permission !== 'planning.return')),
      clearSession,
    }),
    [
      clearSession,
      effectiveRefreshToken,
      effectiveToken,
      effectiveUser,
      impersonation,
      isBootstrapping,
      sessionError,
      normalizedRole,
      permissions,
      support,
    ],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);

  if (!context) {
    throw new Error(t("useSession must be used within SessionProvider."));
  }

  return context;
}
