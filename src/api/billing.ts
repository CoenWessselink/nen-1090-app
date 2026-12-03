import { t } from '@/i18n';
import { getLanguage, type Language } from '@/i18n/language';
import { z } from "zod";
import { apiRequest, optionalRequest, openProtectedFile, downloadUrlAsObjectUrl } from "@/api/client";
import { invoiceSchema } from "@/api/superadminInvoices";
import { legalAcceptanceSchema, legalSetSchema, legalVersionSchema } from '@/api/legal';
import type {
  EnterpriseActionResponse,
  TeamUsersResponse,
  TenantInviteResponse,
  BillingPaymentsResponse,
} from "@/api/enterpriseTypes";

const cents = z.number().int().nonnegative();
const nullableText = z.string().nullable();
const netPricing = {
  pricing_basis: z.literal("net").optional(),
  unit_gross_cents: z.never().optional(),
};
const publicCataloguePricing = {
  pricing_source: z.literal("public_catalogue"),
  pricing_basis: z.literal("gross"),
  unit_gross_cents: cents,
};
export const billingStatusSchema = z.object({
  ok: z.literal(true),
  tenant_id: z.string().uuid(),
  tenant_name: z.string(),
  tenant_status: z.string(),
  access_mode: nullableText,
  revision: cents,
  users_count: cents,
  latest_payment: z.lazy(() => paymentSchema).nullish(),
  subscription: z.object({
    plan_code: nullableText,
    plan_name: nullableText,
    status: z.string(),
    seats: z.number().int().positive().nullable(),
    amount_cents: cents.nullable(),
    pricing_source: z.string().optional(),
    currency: nullableText,
    billing_cycle: z.enum(["monthly", "yearly"]).nullable(),
    current_period_start: nullableText,
    current_period_end: nullableText,
    trial_ends_at: nullableText,
    provider_subscription_id: nullableText,
    revision: cents,
  }),
});
const billingQuoteFields = z.object({
  ok: z.literal(true),
  seats: z.number().int().positive(),
  billing_cycle: z.enum(["monthly", "yearly"]),
  plan_code: z.string(),
  plan_name: z.string(),
  unit_amount_cents: cents,
  subtotal_cents: cents,
  vat_percent: z.number().min(0).max(100),
  vat_cents: cents,
  total_cents: cents,
  currency: z.string().length(3),
  revision: cents,
  legal: legalSetSchema,
});
export const billingQuoteSchema = z
  .discriminatedUnion("pricing_source", [
    billingQuoteFields.extend({
      ...netPricing,
      pricing_source: z.enum(["tenant", "configured"]),
    }),
    billingQuoteFields.extend(publicCataloguePricing),
  ])
  .superRefine((quote, context) => {
    // Public prices are fixed including VAT. Rounding each net unit first can
    // differ from rounding the net subtotal, so each basis has its own check.
    const unitsReconcile = quote.pricing_basis === "gross"
      ? quote.unit_gross_cents * quote.seats === quote.total_cents
      : quote.unit_amount_cents * quote.seats === quote.subtotal_cents;
    if (
      !unitsReconcile ||
      quote.subtotal_cents + quote.vat_cents !== quote.total_cents
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: t("De betaalberekening sluit niet aan."),
      });
  });
const plansSchema = z.object({
  ok: z.literal(true),
  plans: z.array(
    z.discriminatedUnion("pricing_source", [
      z.object({
        ...netPricing,
        billing_cycle: z.enum(["monthly", "yearly"]),
        unit_amount_cents: cents.nullable(),
        pricing_source: z.enum(["tenant", "configured", "unavailable"]),
      }),
      z.object({
        ...publicCataloguePricing,
        billing_cycle: z.enum(["monthly", "yearly"]),
        unit_amount_cents: cents,
      }),
    ]),
  ),
  terms_url: z.string().url().nullable(),
  checkout_configured: z.boolean(),
  revision: cents,
  legal: legalSetSchema,
});
export const paymentSchema = z.object({
  ok: z.literal(true),
  payment_id: z.string().uuid(),
  status: z.string(),
  checkout_url: z.string().url().nullable(),
  amount_cents: cents,
  currency: z.string().length(3),
  seats: z.number().int().positive(),
  billing_cycle: z.enum(["monthly", "yearly"]),
  error_code: nullableText,
  provider_subscription_ready: z.boolean(),
  legal: legalSetSchema.nullish(),
  legal_acceptance: legalAcceptanceSchema.nullish(),
  confirmation: z.object({
    status: z.enum(['pending', 'sending', 'provider_accepted', 'failed', 'unknown']),
    delivery_confirmed: z.literal(false),
    provider_accepted_at: nullableText,
    first_charge_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    notice_days: z.number().int().min(14),
    error_code: nullableText,
    retry_block_reason: nullableText,
  }).nullish(),
}).superRefine((payment, context) => {
  const acceptance = payment.legal_acceptance;
  if (acceptance && (!payment.legal?.validated || acceptance.order_id !== payment.payment_id
      || acceptance.version !== payment.legal.version
      || acceptance.manifest_sha256 !== payment.legal.manifest_sha256)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Het bestelbewijs hoort niet bij deze bestelling of voorwaardenversie.' });
  }
});
export type CustomerBillingStatus = z.infer<typeof billingStatusSchema>;
export type BillingQuote = z.infer<typeof billingQuoteSchema>;
export type BillingCheckoutResponse = z.infer<typeof paymentSchema>;
const paymentMethodSchema = z.object({ id: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/), name: z.string(), image: z.string().nullable(), recurring_method: z.string().optional() });
const paymentMethodsSchema = z.object({
  ok: z.literal(true), provider_mode: z.enum(['live', 'test', 'unavailable', 'disabled']), available: z.boolean(),
  methods: z.array(paymentMethodSchema), recurring_methods: z.array(paymentMethodSchema), message: z.string().nullable(),
});
export async function getCheckoutPaymentMethods(amountCents: number, currency: string) {
  return parse(paymentMethodsSchema, await apiRequest(`/billing/payment-methods?amount_cents=${cents.min(100).parse(amountCents)}&currency=${encodeURIComponent(currency)}`));
}
export type BillingPreviewRequest = {
  seats?: number;
  target_seats?: number;
  targetSeats?: number;
  billing_cycle?: "monthly" | "yearly";
  plan_code?: string;
  targetPlan?: string;
  plan?: string;
};
export type BillingCheckoutRequest = {
  language?: Language;
  seats: number;
  billing_cycle: "monthly" | "yearly";
  accepted_terms: boolean;
  accepted_recurring_payment: boolean;
  accepted_business_order: boolean;
  accepted_legal_version: string;
  accepted_legal_digest: string;
  expected_revision: number;
  expected_total_cents: number;
  request_key: string;
};
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error(
      t("De facturatiegegevens zijn onvolledig of sluiten niet aan. De betaling is niet bevestigd."),
    );
  return result.data;
}
export function checkoutPayload(payload: BillingCheckoutRequest) {
  return z
    .object({
      language: z.enum(['nl', 'de', 'en']),
      seats: z.number().int().min(1).max(1000),
      billing_cycle: z.enum(["monthly", "yearly"]),
      accepted_terms: z.literal(true),
      accepted_recurring_payment: z.literal(true),
      accepted_business_order: z.literal(true),
      accepted_legal_version: legalVersionSchema,
      accepted_legal_digest: z.string().regex(/^[a-f0-9]{64}$/),
      expected_revision: cents,
      expected_total_cents: cents.min(100),
      request_key: z.string().uuid(),
    })
    .parse({ language: getLanguage(), ...payload });
}
export async function getTenantBillingStatus() {
  return parse(billingStatusSchema, await apiRequest("/billing/current"));
}
export async function getBillingPaymentStatus(paymentId: string) {
  return parse(
    paymentSchema,
    await apiRequest(
      `/billing/payment-status/${encodeURIComponent(z.string().uuid().parse(paymentId))}`,
    ),
  );
}
export async function refreshBillingPaymentStatus(paymentId: string) {
  return parse(
    paymentSchema,
    await apiRequest(
      `/billing/payment-status/${encodeURIComponent(z.string().uuid().parse(paymentId))}/refresh`,
      { method: "POST", body: "{}" },
    ),
  );
}
export async function getTenantBillingInvoices() {
  return parse(
    z.object({ ok: z.literal(true), items: z.array(invoiceSchema) }),
    await apiRequest("/billing/invoices"),
  );
}
export async function saveBillingOrderProof(paymentId: string) {
  const id = z.string().uuid().parse(paymentId);
  const { url, filename } = await downloadUrlAsObjectUrl(`/billing/payment-status/${encodeURIComponent(id)}/order-proof`);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename || `WeldInspectPro-bestelling-${id}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export async function openTenantInvoice(invoiceId: string) {
  return openProtectedFile(
    `/billing/invoices/${encodeURIComponent(z.string().uuid().parse(invoiceId))}/pdf`,
  );
}
export function getTenantBillingPayments() {
  return apiRequest<BillingPaymentsResponse>("/billing/payments");
}
export async function getBillingPlans() {
  return parse(plansSchema, await apiRequest("/billing/customer/plans"));
}
export async function getTenantBillingPreview(payload?: BillingPreviewRequest) {
  const body = z
    .object({
      seats: z.number().int().min(1).max(1000),
      billing_cycle: z.enum(["monthly", "yearly"]),
    })
    .parse({
      seats: payload?.seats ?? payload?.target_seats ?? payload?.targetSeats,
      billing_cycle: payload?.billing_cycle,
    });
  return parse(
    billingQuoteSchema,
    await apiRequest("/billing/preview", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}
export async function createTenantBillingCheckout(
  payload: BillingCheckoutRequest,
) {
  return parse(
    paymentSchema,
    await apiRequest("/billing/checkout/trial-upgrade", {
      method: "POST",
      body: JSON.stringify(checkoutPayload(payload)),
      timeoutMs: 35000,
    }),
  );
}
export function changeTenantSeats(payload: BillingCheckoutRequest) {
  return apiRequest<BillingCheckoutResponse>("/billing/change-seats", {
    method: "POST",
    body: JSON.stringify(checkoutPayload(payload)),
  });
}
export const changeTenantPlan = changeTenantSeats;
export function retryTenantPayment() {
  return apiRequest<BillingCheckoutResponse>("/billing/retry-payment", {
    method: "POST",
    body: "{}",
  });
}
export function cancelTenantSubscriptionSelfService() {
  return apiRequest<EnterpriseActionResponse>("/billing/cancel", {
    method: "POST",
    body: "{}",
  });
}

export function getTeamUsers() {
  return optionalRequest<TeamUsersResponse>(["/team/users", "/tenant/users"]);
}

export function inviteTeamUser(payload: { email: string; role: string }) {
  return optionalRequest<TenantInviteResponse>(
    ["/team/invite", "/tenant/users/invite"],
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}
