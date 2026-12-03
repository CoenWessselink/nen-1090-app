import { t } from '@/i18n';
import { z } from "zod";
import { apiRequest } from "@/api/client";

const record = z.record(z.unknown());
const nullableText = z.string().nullable().optional();
const money = z.number().int().nonnegative().nullable();
const revision = z.number().int().nonnegative();
const planSchema = z.object({
  code: z.string().min(1),
  name: z.string(),
  description: z.string().nullable().optional(),
  is_active: z.boolean(),
  price_monthly_cents: money,
  price_yearly_cents: money,
  currency: z.string(),
  limits_json: record,
  features_json: record,
  sort_order: z.number(),
});
const subscriptionSchema = z
  .object({
    tenant_id: z.string().min(1),
    plan_code: nullableText,
    plan_name: nullableText,
    status: z.string().min(1),
    billing_provider: nullableText,
    provider_customer_id: nullableText,
    provider_subscription_id: nullableText,
    trial_started_at: nullableText,
    trial_ends_at: nullableText,
    current_period_start: nullableText,
    current_period_end: nullableText,
    cancelled_at: nullableText,
    suspended_at: nullableText,
    grace_until: nullableText,
    currency: nullableText,
    amount_cents: money,
    interval: nullableText,
    notes: nullableText,
    created_at: nullableText,
    updated_at: nullableText,
    revision,
    pricing_source: nullableText,
    provider_sync_required: z.boolean().optional(),
    seats: z.number().int().positive().nullable().optional(),
    access_mode: nullableText,
    cancel_at_period_end: z.boolean().optional(),
    pending_change: z
      .object({
        id: z.string().uuid(),
        action: z.string(),
        status: z.string(),
        reason: z.string(),
        effective_at: z.string(),
        target: record,
        error_code: z.string().nullable(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();
const limitSchema = z.object({
  key: z.string(),
  label: z.string(),
  limit: z.number().nonnegative().nullable(),
  used: z.number().nonnegative().nullable(),
  unlimited: z.boolean(),
  source: z.enum(["plan", "tenant_override", "unknown"]),
  status: z.enum(["ok", "warning", "exceeded", "unavailable"]),
  reason: nullableText,
  enforcement: z.enum(["enforced", "configured_only"]).optional(),
});
const featureSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: nullableText,
  default_enabled: z.boolean(),
  category: z.string(),
  is_active: z.boolean(),
});
const tenantFeatureSchema = z.object({
  feature_key: z.string(),
  name: z.string(),
  category: z.string(),
  enabled: z.boolean(),
  source: z.enum(["default", "plan", "tenant_override", "unknown"]),
  enforcement: z.enum(["enforced", "configured_only"]).optional(),
  reason: nullableText,
});
const auditSchema = z.object({
  id: z.string(),
  tenant_id: nullableText,
  actor_user_id: nullableText,
  actor_email: nullableText,
  actor_role: nullableText,
  action: z.string(),
  entity_type: nullableText,
  entity_id: nullableText,
  reason: nullableText,
  before_json: record.nullable(),
  after_json: record.nullable(),
  request_id: nullableText,
  created_at: z.string(),
});
const limitsSchema = z.object({
  ok: z.literal(true),
  tenant_id: z.string(),
  plan_code: nullableText,
  revision,
  limits: z.array(limitSchema),
});
const featuresSchema = z.object({
  ok: z.literal(true),
  revision,
  items: z.array(tenantFeatureSchema),
});
const overviewSchema = z.object({
  ok: z.literal(true),
  active_tenants: z.number().int().nonnegative(),
  trial_tenants: z.number().int().nonnegative(),
  suspended_tenants: z.number().int().nonnegative(),
  past_due_tenants: z.number().int().nonnegative(),
  mrr_cents: money,
  exceeded_limits: z.number().int().nonnegative().nullable(),
  active_impersonations: z.number().int().nonnegative().nullable(),
  feature_overrides: z.number().int().nonnegative().nullable(),
  unavailable_metrics: z.record(z.string()),
  generated_at: z.string(),
});

export type PlanDefinition = z.infer<typeof planSchema>;
export type TenantSubscription = z.infer<typeof subscriptionSchema>;
export type TenantLimitRow = z.infer<typeof limitSchema>;
export type TenantLimitSummary = z.infer<typeof limitsSchema>;
export type FeatureFlag = z.infer<typeof featureSchema>;
export type TenantFeatureFlag = z.infer<typeof tenantFeatureSchema>;
export type TenantFeatureSummary = z.infer<typeof featuresSchema>;
export type GovernanceAuditEvent = z.infer<typeof auditSchema>;
export type CommercialOverview = z.infer<typeof overviewSchema>;
export type SubscriptionChange = {
  plan_code: string;
  status: string;
  billing_cycle: "monthly" | "yearly";
  price_override_cents: number | null;
  reason: string;
  expected_revision: number;
  seats?: number;
  effective_at?: string | null;
  sync_provider?: boolean;
};

function parse<T>(schema: z.ZodType<T>, value: unknown, subject: string): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error(
      t("{value0}: het antwoord van de server is onvolledig of heeft een onjuist formaat. Vernieuw de gegevens; wijzigingen zijn niet bevestigd.", { value0: subject }),
    );
  return result.data;
}
function id(value: string) {
  if (!value?.trim()) throw new Error(t("Bedrijf of instelling ontbreekt."));
  return encodeURIComponent(value);
}
function auditReason(value: string) {
  const reason = value.trim();
  if (reason.length < 3)
    throw new Error(t("Vul een reden van minimaal 3 tekens in."));
  return reason;
}
function checkedRevision(value: number) {
  return revision.parse(value);
}
async function mutate(
  path: string,
  method: string,
  payload: Record<string, unknown>,
) {
  const result = await apiRequest<unknown>(path, {
    method,
    body: JSON.stringify(payload),
  });
  return parse(
    z.object({ ok: z.literal(true) }).passthrough(),
    result,
    t("Wijziging"),
  );
}

export async function getCommercialOverview(): Promise<CommercialOverview> {
  return parse(
    overviewSchema,
    await apiRequest("/superadmin/commercial/overview"),
    t("Commercieel overzicht"),
  );
}
export async function getPlans(): Promise<PlanDefinition[]> {
  return parse(
    z.object({ ok: z.literal(true), items: z.array(planSchema) }),
    await apiRequest("/superadmin/commercial/plans"),
    t("Abonnementen"),
  ).items;
}
export async function getTenantSubscription(
  tenantId: string,
): Promise<TenantSubscription> {
  const result = parse(
    z.object({ ok: z.literal(true), subscription: subscriptionSchema }),
    await apiRequest(
      `/superadmin/commercial/tenants/${id(tenantId)}/subscription`,
    ),
    t("Abonnement"),
  );
  if (result.subscription.tenant_id !== tenantId)
    throw new Error(t("De abonnementsgegevens horen bij een ander bedrijf."));
  return result.subscription;
}
export async function updateTenantSubscription(
  tenantId: string,
  payload: SubscriptionChange,
): Promise<TenantSubscription> {
  const result = parse(
    z.object({ ok: z.literal(true), subscription: subscriptionSchema }),
    await apiRequest(
      `/superadmin/commercial/tenants/${id(tenantId)}/subscription`,
      {
        method: "PUT",
        body: JSON.stringify({
          ...payload,
          reason: auditReason(payload.reason),
          expected_revision: checkedRevision(payload.expected_revision),
        }),
      },
    ),
    t("Abonnement wijzigen"),
  );
  if (result.subscription.tenant_id !== tenantId)
    throw new Error(t("De bevestiging hoort bij een ander bedrijf."));
  return result.subscription;
}
export async function previewSubscriptionChange(
  tenantId: string,
  payload: SubscriptionChange,
) {
  return parse(
    z.object({
      ok: z.literal(true),
      provider_change: z.boolean(),
      before_amount_cents: money,
      after_amount_cents: money,
      currency: z.string(),
      vat_percent: z.number().nullable(),
      generated_at: z.string(),
    }),
    await apiRequest(
      `/superadmin/commercial/tenants/${id(tenantId)}/subscription-preview`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
    t("Betaalafspraak controleren"),
  );
}
export async function cancelScheduledSubscriptionChange(
  tenantId: string,
  changeId: string,
  reason: string,
  expectedRevision: number,
) {
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/subscription-changes/${id(changeId)}`,
    "DELETE",
    {
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export async function retryScheduledSubscriptionChange(
  tenantId: string,
  changeId: string,
  reason: string,
  expectedRevision: number,
) {
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/subscription-changes/${id(changeId)}/retry`,
    "POST",
    {
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export async function cancelProviderSubscription(
  tenantId: string,
  reason: string,
  expectedRevision: number,
) {
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/cancel-provider-subscription`,
    "POST",
    {
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export async function extendTrial(
  tenantId: string,
  days: number,
  reason: string,
  expectedRevision: number,
): Promise<void> {
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new Error(t("Kies 1 tot en met 365 hele dagen."));
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/extend-trial`,
    "POST",
    {
      days,
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
async function lifecycle(
  tenantId: string,
  action: "suspend" | "reactivate" | "cancel",
  reason: string,
  expectedRevision: number,
) {
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/${action}`,
    "POST",
    {
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export const suspendTenant = (
  tenantId: string,
  reason: string,
  expectedRevision: number,
) => lifecycle(tenantId, "suspend", reason, expectedRevision);
export const reactivateTenant = (
  tenantId: string,
  reason: string,
  expectedRevision: number,
) => lifecycle(tenantId, "reactivate", reason, expectedRevision);
export const cancelTenant = (
  tenantId: string,
  reason: string,
  expectedRevision: number,
) => lifecycle(tenantId, "cancel", reason, expectedRevision);

export async function getTenantLimits(
  tenantId: string,
): Promise<TenantLimitSummary> {
  const result = parse(
    limitsSchema,
    await apiRequest(`/superadmin/commercial/tenants/${id(tenantId)}/limits`),
    t("Limieten"),
  );
  if (result.tenant_id !== tenantId)
    throw new Error(t("De limieten horen bij een ander bedrijf."));
  return result;
}
export async function updateTenantLimit(
  tenantId: string,
  limitKey: string,
  payload: {
    limit?: number;
    unlimited?: boolean;
    reason: string;
    expected_revision: number;
  },
): Promise<void> {
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/limits/${id(limitKey)}`,
    "PATCH",
    {
      ...payload,
      reason: auditReason(payload.reason),
      expected_revision: checkedRevision(payload.expected_revision),
    },
  );
}
export async function resetTenantLimit(
  tenantId: string,
  limitKey: string,
  reason: string,
  expectedRevision: number,
): Promise<void> {
  await mutate(
    `/superadmin/commercial/tenants/${id(tenantId)}/limits/${id(limitKey)}`,
    "DELETE",
    {
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export async function getFeatureFlags(): Promise<FeatureFlag[]> {
  return parse(
    z.object({ ok: z.literal(true), items: z.array(featureSchema) }),
    await apiRequest("/superadmin/governance/feature-flags"),
    t("Functies"),
  ).items;
}
export async function getTenantFeatureFlags(
  tenantId: string,
): Promise<TenantFeatureSummary> {
  return parse(
    featuresSchema,
    await apiRequest(
      `/superadmin/governance/tenants/${id(tenantId)}/feature-flags`,
    ),
    "Functie-instellingen",
  );
}
export async function updateTenantFeatureFlag(
  tenantId: string,
  featureKey: string,
  enabled: boolean,
  reason: string,
  expectedRevision: number,
): Promise<void> {
  await mutate(
    `/superadmin/governance/tenants/${id(tenantId)}/feature-flags/${id(featureKey)}`,
    "PUT",
    {
      enabled,
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export async function resetTenantFeatureFlag(
  tenantId: string,
  featureKey: string,
  reason: string,
  expectedRevision: number,
): Promise<void> {
  await mutate(
    `/superadmin/governance/tenants/${id(tenantId)}/feature-flags/${id(featureKey)}`,
    "DELETE",
    {
      reason: auditReason(reason),
      expected_revision: checkedRevision(expectedRevision),
    },
  );
}
export async function getGovernanceAuditLog(params?: {
  tenant_id?: string;
  action?: string;
  limit?: number;
}): Promise<GovernanceAuditEvent[]> {
  const query = new URLSearchParams();
  if (params?.tenant_id) query.set("tenant_id", params.tenant_id);
  if (params?.action) query.set("action", params.action);
  query.set("limit", String(params?.limit ?? 100));
  return parse(
    z.object({ ok: z.literal(true), items: z.array(auditSchema) }),
    await apiRequest(`/superadmin/governance/audit?${query}`),
    t("Wijzigingshistorie"),
  ).items;
}
