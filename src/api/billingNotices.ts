import { z } from 'zod';
import { apiRequest } from '@/api/client';
import { paymentSchema } from '@/api/billing';
import { t } from '@/i18n';

const nullableText = z.string().nullable();
const count = z.number().int().nonnegative();
const id = z.string().uuid();

export const billingNoticeStatusSchema = z.enum(['pending', 'sending', 'provider_accepted', 'failed', 'unknown']);
export const billingNoticeSchema = z.object({
  checkout_id: id,
  tenant_id: id,
  notification_id: id,
  company_name: nullableText,
  recipient_email: nullableText,
  status: billingNoticeStatusSchema,
  provider: z.literal('resend'),
  delivery_confirmed: z.literal(false),
  provider_id: nullableText,
  attempts: count,
  provider_attempts: count,
  first_attempt_at: nullableText,
  last_attempt_at: nullableText,
  provider_accepted_at: nullableText,
  created_at: nullableText,
  first_charge_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  notice_days: z.literal(14),
  legal_version: nullableText,
  error_code: nullableText,
  last_failure_code: nullableText,
  last_failure_at: nullableText,
  retry_allowed: z.boolean(),
  retry_block_reason: nullableText,
});

export const billingNoticesSchema = z.object({
  ok: z.literal(true),
  items: z.array(billingNoticeSchema),
}).refine((value) => new Set(value.items.map((item) => item.checkout_id)).size === value.items.length, {
  message: 'De lijst bevat dubbele bestelreferenties.',
});

const retryResponseSchema = z.object({
  ok: z.literal(true),
  notification: billingNoticeSchema,
  payment: paymentSchema,
});
const retryReasonSchema = z.string().trim().min(3).max(500);
const listOptionsSchema = z.object({
  status: billingNoticeStatusSchema.optional(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: count.default(0),
});

export type BillingNotice = z.infer<typeof billingNoticeSchema>;
export type BillingNoticeStatus = z.infer<typeof billingNoticeStatusSchema>;
export type BillingNotices = z.infer<typeof billingNoticesSchema>;
export type BillingNoticeListOptions = z.input<typeof listOptionsSchema>;

export async function getBillingNotices(options: BillingNoticeListOptions = {}, signal?: AbortSignal): Promise<BillingNotices> {
  const parsed = listOptionsSchema.parse(options);
  const params = new URLSearchParams({ limit: String(parsed.limit), offset: String(parsed.offset) });
  if (parsed.status) params.set('status', parsed.status);
  const result = billingNoticesSchema.safeParse(await apiRequest(`/superadmin/billing/notices?${params}`, { signal }));
  if (!result.success) throw new Error(t('De bestelbevestigingen zijn onvolledig of sluiten niet aan. Haal de status opnieuw op.'));
  return result.data;
}

export async function retryBillingNotice(checkoutId: string, reason: string) {
  const checkout = id.parse(checkoutId);
  const body = { reason: retryReasonSchema.parse(reason) };
  const result = retryResponseSchema.safeParse(await apiRequest(`/superadmin/billing/notices/${encodeURIComponent(checkout)}/retry`, {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: 35_000,
  }));
  if (!result.success || result.data.notification.checkout_id !== checkout || result.data.payment.payment_id !== checkout) {
    throw new Error(t('De verzenduitkomst kon niet aan deze bestelling worden gekoppeld. Controleer eerst de actuele status.'));
  }
  return result.data;
}
