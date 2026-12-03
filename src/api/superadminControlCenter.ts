import { t } from '@/i18n';
import { apiRequest } from "@/api/client";
import type { TenantUser } from "@/types/domain";

type R = Record<string, unknown>;

// ── Types ──

export type PlatformHealth = {
  status: "healthy" | "degraded" | "down" | "unknown";
  unavailable_metrics?: Record<string, string>;
  api: {
    status: string;
    version: string;
    environment: string;
    current_time: string;
  };
  database: { status: string; latency_ms: number | null };
  auth: { status: string; access_ttl_min: number; refresh_ttl_days: number };
  mail: { status: string; provider: string };
  storage: { status: string; uploads_available: boolean };
  counts: {
    tenants: number;
    users: number;
    projects: number;
    welds: number;
    inspections: number;
    attachments: number;
  };
  recent: {
    errors_24h: number;
    activations_pending: number;
    failed_logins_24h: number;
  };
};

export type SuperadminTenantSummary = {
  tenant_id: string;
  tenant_name: string;
  status: string;
  plan: string;
  created_at: string;
  users_count: number;
  active_users_count: number;
  projects_count: number;
  welds_count: number;
  inspections_count: number;
  attachments_count: number;
  last_login_at: string | null;
  activation_pending_count: number;
  errors_24h: number;
};

export type Tenant360 = {
  tenant: {
    id: string;
    name: string;
    status: string;
    created_at: string;
    plan: string;
    trial_ends_at: string | null;
  };
  company: {
    company_name: string;
    email: string;
    phone: string;
    website: string;
    logo_url: string;
  };
  users: TenantUser[];
  projects: Array<R>;
  counts: {
    users: number;
    projects: number;
    welds: number;
    inspections: number;
    materials: number;
    wps: number;
    welders: number;
    attachments: number;
  };
  onboarding: {
    pending_activations: number;
    activated_users: number;
    last_activation_sent_at: string | null;
  };
  errors: {
    last_24h: number;
    last_error_at: string | null;
    top_errors: Array<R>;
  };
};

export type SuperadminErrorRow = {
  id: string;
  created_at: string;
  tenant_id: string;
  tenant_name: string;
  user_email: string;
  method: string;
  path: string;
  status_code: number;
  message: string;
  resolved: boolean;
};

export type OnboardingRow = {
  tenant_id: string;
  tenant_name: string;
  user_id: string;
  email: string;
  name: string;
  status:
    "pending_activation" | "activated" | "expired" | "blocked" | "unknown";
  created_at: string;
  activation_sent_at: string | null;
  activated_at: string | null;
};

// ── API functions ──

export async function getSuperadminHealth(): Promise<PlatformHealth> {
  const result = await apiRequest<
    PlatformHealth & { unavailable_metrics?: Record<string, string> }
  >("/superadmin/control-center/health");
  if (
    !result ||
    !result.api ||
    !result.database ||
    !result.counts ||
    !result.recent
  )
    throw new Error(
      t("Platformstatus is onvolledig. De werking kan niet worden vastgesteld."),
    );
  return result;
}

export async function getSuperadminTenants(): Promise<
  SuperadminTenantSummary[]
> {
  const result = await apiRequest<{ items: SuperadminTenantSummary[] }>(
    "/superadmin/control-center/tenants",
  );
  if (!Array.isArray(result?.items))
    throw new Error(t("Klantenoverzicht is niet beschikbaar."));
  return result.items;
}

export async function getTenant360(tenantId: string): Promise<Tenant360> {
  const result = await apiRequest<Tenant360>(
    `/superadmin/control-center/tenants/${encodeURIComponent(tenantId)}`,
  );
  if (!result?.tenant || result.tenant.id !== tenantId)
    throw new Error(
      t("De klantgegevens zijn onvolledig of horen bij een andere klant."),
    );
  return result;
}

export async function getSuperadminErrors(): Promise<SuperadminErrorRow[]> {
  const result = await apiRequest<{
    items: SuperadminErrorRow[];
    error?: string;
  }>("/superadmin/control-center/errors");
  if (result?.error || !Array.isArray(result?.items))
    throw new Error(t("De foutenregistratie is niet beschikbaar."));
  return result.items;
}

export async function getSuperadminOnboarding(): Promise<OnboardingRow[]> {
  const result = await apiRequest<{ items: OnboardingRow[] }>(
    "/superadmin/control-center/onboarding",
  );
  if (!Array.isArray(result?.items))
    throw new Error(t("De activatiegegevens zijn niet beschikbaar."));
  return result.items;
}

export async function resendActivation(userId: string): Promise<void> {
  await apiRequest(
    `/superadmin/control-center/onboarding/${userId}/resend-activation`,
    { method: "POST" },
  );
}

export async function generateActivationLink(
  userId: string,
): Promise<{ link: string }> {
  return apiRequest<{ link: string }>(
    `/superadmin/control-center/onboarding/${userId}/generate-activation-link`,
    { method: "POST" },
  );
}

export async function markActivated(userId: string): Promise<void> {
  await apiRequest(
    `/superadmin/control-center/onboarding/${userId}/mark-activated`,
    { method: "POST" },
  );
}
