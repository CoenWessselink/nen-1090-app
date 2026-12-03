import { t } from '@/i18n';
import { z } from 'zod';
import { apiRequest } from '@/api/client';
import { legalSetSchema } from '@/api/legal';

const nullableText = z.string().nullable();
const cents = z.number().int().nonnegative();
const cycle = z.enum(['monthly', 'yearly']);
const publicPlan = z.object({
  billing_cycle: cycle,
  seats: z.literal(1),
  plan_name: z.string(),
  currency: z.literal('EUR'),
  unit_gross_cents: cents,
  subtotal_cents: cents,
  vat_cents: cents,
  total_cents: cents,
  vat_percent: z.number().min(0).max(100),
  pricing_basis: z.literal('gross'),
}).superRefine((plan, context) => {
  if (plan.subtotal_cents + plan.vat_cents !== plan.total_cents ||
      plan.unit_gross_cents * plan.seats !== plan.total_cents) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: t("De tarieven sluiten niet aan.") });
  }
});

export const platformBillingSettingsSchema = z.object({
  ok: z.literal(true),
  editable: z.literal(false),
  configuration_source: z.literal('server'),
  checkout_configured: z.boolean(),
  provider: z.object({
    name: z.literal('Mollie'),
    mode: z.enum(['live', 'test', 'unconfigured']),
    configured: z.boolean(),
    verified: z.literal(false),
    verification_status: z.literal('not_checked'),
    dashboard_url: z.literal('https://my.mollie.com/dashboard'),
    recovery_mode: z.boolean(),
  }),
  seller: z.object({ name: nullableText, address: nullableText, email: nullableText, vat_number: nullableText, kvk: nullableText, iban: nullableText }),
  urls: z.object({ app_url: nullableText, api_url: nullableText, marketing_url: nullableText, terms_url: nullableText, webhook_url: nullableText }),
  terms: z.object({ url: nullableText, version: nullableText, version_recorded: z.boolean() }),
  legal: legalSetSchema.optional(),
  confirmation: z.object({
    configured: z.boolean(),
    provider: z.literal('Resend'),
    provider_verified: z.literal(false),
    notice_days: z.literal(14),
    admin_path: z.literal('/api/v1/superadmin/billing/notices'),
  }).optional(),
  public_plans: z.array(publicPlan),
  tenant_prices: z.array(z.object({ billing_cycle: cycle, unit_amount_cents: cents.nullable(), pricing_basis: z.literal('net'), pricing_source: z.enum(['configured', 'unavailable']) })),
  issues: z.array(z.object({ code: z.string(), message: z.string(), fields: z.array(z.string()) })),
  recurring: z.object({ implementation_available: z.boolean(), provider_verified: z.literal(false), status: z.literal('not_checked') }),
});

export type PlatformBillingSettings = z.infer<typeof platformBillingSettingsSchema>;

export async function getPlatformBillingSettings() {
  const result = platformBillingSettingsSchema.safeParse(await apiRequest('/superadmin/billing/settings'));
  if (!result.success) throw new Error(t("De betaalinstellingen zijn onvolledig of sluiten niet aan. Vernieuw de gegevens."));
  return result.data;
}
