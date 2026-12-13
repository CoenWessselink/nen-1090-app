import { t } from '@/i18n';
import { z } from 'zod';
import { apiRequest } from '@/api/client';

const memberSchema = z.object({
  tenant_user_id: z.string().min(1),
  user_id: z.string().min(1),
  email: z.string().min(1),
  name: z.string().nullable(),
  role: z.string().min(1),
  status: z.string().min(1),
  created_at: z.string().nullable(),
});

const teamSchema = z.object({
  ok: z.literal(true),
  users: z.array(memberSchema),
});

export type CompanyMember = z.infer<typeof memberSchema>;

// The backend selects memberships using the authenticated tenant context. Do
// not substitute platform-wide users or turn an unavailable response into [].
export async function getCompanyMembers(): Promise<CompanyMember[]> {
  const result = teamSchema.safeParse(await apiRequest('/team/users'));
  if (!result.success) {
    throw new Error(t("De gebruikersgegevens zijn onvolledig. Probeer opnieuw."));
  }
  return result.data.users;
}

export function companyRoleLabel(value: string | null | undefined) {
  const key = String(value || '').replace(/[^a-zA-Z]/g, '').toLowerCase();
  const labels: Record<string, string> = {
    owner: t("Eigenaar"),
    tenantowner: t("Eigenaar"),
    admin: t("Beheerder"),
    tenantadmin: t("Beheerder"),
    platformadmin: t("Platformbeheerder"),
    superadmin: t("Platformbeheerder"),
    tenantuser: t("Medewerker"),
    user: t("Medewerker"),
    inspector: t("Inspecteur"),
    weldingcoordinator: t("Lascoördinator"),
    viewer: t("Lezer"),
    planner: t("Planner"),
    qc: t("Kwaliteitscontrole"),
    auditor: t("Auditor"),
  };
  return labels[key] || value || t("Niet beschikbaar");
}

export function companyMemberStatusLabel(status: string) {
  const labels: Record<string, string> = {
    active: t("Actief"),
    deactivated: t("Uitgeschakeld"),
    inactive: t("Niet actief"),
    invited: t("Uitgenodigd"),
    pending: t("In afwachting"),
  };
  return labels[status] || status;
}
