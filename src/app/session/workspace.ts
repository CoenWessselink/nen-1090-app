import { useAuthStore } from '@/app/store/auth-store';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
export function workspaceKey(
  email?: string,
  tenantId?: string | number,
  supportId?: string,
) {
  return JSON.stringify([
    email || 'anonymous',
    tenantId || '',
    supportId || 'own',
  ]);
}
export function getWorkspaceKey() {
  const user = useAuthStore.getState().user;
  const support = useSupportSessionStore.getState().session;
  return workspaceKey(
    user?.email,
    support?.tenant_id || user?.tenantId,
    support?.id,
  );
}
export function useWorkspaceKey() {
  const user = useAuthStore((state) => state.user);
  const support = useSupportSessionStore((state) => state.session);
  return workspaceKey(
    user?.email,
    support?.tenant_id || user?.tenantId,
    support?.id,
  );
}
