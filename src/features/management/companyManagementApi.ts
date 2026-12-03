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
    throw new Error('De gebruikersgegevens zijn onvolledig. Probeer opnieuw.');
  }
  return result.data.users;
}

export function companyRoleLabel(value: string | null | undefined) {
  const key = String(value || '').replace(/[^a-zA-Z]/g, '').toLowerCase();
  const labels: Record<string, string> = {
    owner: 'Eigenaar',
    tenantowner: 'Eigenaar',
    admin: 'Beheerder',
    tenantadmin: 'Beheerder',
    platformadmin: 'Platformbeheerder',
    superadmin: 'Platformbeheerder',
    tenantuser: 'Medewerker',
    user: 'Medewerker',
    inspector: 'Inspecteur',
    viewer: 'Lezer',
    planner: 'Planner',
    qc: 'Kwaliteitscontrole',
    auditor: 'Auditor',
  };
  return labels[key] || value || 'Niet beschikbaar';
}

export function companyMemberStatusLabel(status: string) {
  const labels: Record<string, string> = {
    active: 'Actief',
    deactivated: 'Uitgeschakeld',
    inactive: 'Niet actief',
    invited: 'Uitgenodigd',
    pending: 'In afwachting',
  };
  return labels[status] || status;
}
