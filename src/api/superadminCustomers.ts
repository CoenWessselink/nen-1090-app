import { t } from '@/i18n';
import { z } from "zod";
import { apiRequest } from "@/api/client";

const nullableText = z.string().nullable();
const revision = z.number().int().nonnegative();
const attention = z.object({
  key: z.string(),
  label: z.string(),
  tab: z.string(),
});
const customerSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: z.string(),
  access_mode: nullableText,
  plan_code: nullableText,
  created_at: nullableText,
  trial_ends_at: nullableText,
  revision,
  contact_person: nullableText,
  email: nullableText,
  users_count: z.number().int().nonnegative(),
  active_users_count: z.number().int().nonnegative(),
  projects_count: z.number().int().nonnegative().nullable(),
  pending_invitations: z.number().int().nonnegative(),
  attention: z.array(attention),
});
const userSchema = z.object({
  id: z.string().uuid(),
  name: nullableText,
  email: z.string(),
  role: z.string(),
  is_active: z.boolean(),
  created_at: nullableText,
  last_login_at: nullableText,
  invitation_id: nullableText,
  invitation_status: z.string(),
  invitation_sent_at: nullableText,
  invitation_expires_at: nullableText,
  invitation_error: nullableText,
});
const dossierSchema = z.object({
  ok: z.literal(true),
  customer: customerSchema,
  profile: z.record(nullableText),
  profile_conflicts: z.array(
    z.object({
      field: z.string(),
      profile_value: nullableText,
      legacy_value: nullableText,
    }),
  ),
  users: z.array(userSchema),
});
export const supportSessionSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  tenant_name: z.string(),
  mode: z.literal("read_only"),
  expires_at: z.string(),
});
export type Customer = z.infer<typeof customerSchema>;
export type CustomerUser = z.infer<typeof userSchema>;
export type CustomerDossier = z.infer<typeof dossierSchema>;
export type SupportSession = z.infer<typeof supportSessionSchema>;
export type CreateCustomerInput = {
  name: string;
  contact_person: string;
  admin_email: string;
  access: "trial" | "agreement";
  plan_code: string;
  trial_days: number;
  billing_cycle: "monthly" | "yearly";
  reason: string;
  request_key: string;
};
export type CustomerMutation = { reason: string; expected_revision: number };

export function parseCustomerResponse<T>(
  schema: z.ZodType<T>,
  value: unknown,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(
      t("De klantgegevens van de server zijn onvolledig. De actie is niet bevestigd. Vernieuw de gegevens."),
    );
  return parsed.data;
}
const id = (value: string) =>
  encodeURIComponent(z.string().uuid().parse(value));
const path = (customerId: string) => `/superadmin/customers/${id(customerId)}`;
function mutation(body: CustomerMutation) {
  if (body.reason.trim().length < 3)
    throw new Error(t("Vul een reden van minimaal 3 tekens in."));
  return {
    ...body,
    reason: body.reason.trim(),
    expected_revision: revision.parse(body.expected_revision),
  };
}
export async function listCustomers(
  params: {
    q?: string;
    status?: string;
    attention?: boolean;
    offset?: number;
  } = {},
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ limit: "100" });
  if (params.q) query.set("q", params.q);
  if (params.status) query.set("status", params.status);
  if (params.attention) query.set("attention", "true");
  if (params.offset) query.set("offset", String(params.offset));
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      items: z.array(customerSchema),
      total: z.number().int().nonnegative(),
      limit: z.number().int(),
      offset: z.number().int(),
      generated_at: z.string(),
    }),
    await apiRequest(`/superadmin/customers?${query}`, { signal }),
  );
}
export async function getCustomer(customerId: string) {
  const result = parseCustomerResponse(
    dossierSchema,
    await apiRequest(path(customerId)),
  );
  if (result.customer.id !== customerId)
    throw new Error(t("De gegevens horen bij een andere klant."));
  return result;
}
export async function createCustomer(body: CreateCustomerInput) {
  return parseCustomerResponse(
    dossierSchema,
    await apiRequest("/superadmin/customers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}
export async function updateCustomerProfile(
  customerId: string,
  values: Record<string, string | null>,
  body: CustomerMutation,
  confirmProfileConflicts = false,
) {
  return parseCustomerResponse(
    dossierSchema,
    await apiRequest(`${path(customerId)}/profile`, {
      method: "PATCH",
      body: JSON.stringify({
        ...mutation(body),
        values,
        confirm_profile_conflicts: confirmProfileConflicts,
      }),
    }),
  );
}
export const customerRoles = ["tenant_user", "inspector", "welding_coordinator", "viewer", "tenant_admin"] as const;
export type CustomerRole = typeof customerRoles[number];

export async function addCustomerUser(
  customerId: string,
  body: CustomerMutation & {
    name: string;
    email: string;
    role: CustomerRole;
  },
) {
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      user_id: z.string().uuid(),
      invitation_id: z.string().uuid(),
      existing_account: z.boolean(),
      revision,
    }),
    await apiRequest(`${path(customerId)}/users`, {
      method: "POST",
      body: JSON.stringify({ ...body, ...mutation(body) }),
    }),
  );
}
export async function changeCustomerUser(
  customerId: string,
  userId: string,
  body: CustomerMutation & {
    role?: CustomerRole;
    revoke?: boolean;
  },
) {
  return parseCustomerResponse(
    z.object({ ok: z.literal(true), revision }),
    await apiRequest(`${path(customerId)}/users/${id(userId)}`, {
      method: "PATCH",
      body: JSON.stringify({ ...body, ...mutation(body) }),
    }),
  );
}
export async function sendCustomerInvitation(
  customerId: string,
  invitationId: string,
  body: CustomerMutation,
) {
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      sent: z.boolean(),
      status: z.string(),
      revision,
      superseded: z.boolean().optional(),
      message: nullableText.optional(),
    }),
    await apiRequest(
      `${path(customerId)}/invitations/${id(invitationId)}/send`,
      { method: "POST", body: JSON.stringify(mutation(body)) },
    ),
  );
}
export function invitationDeliveryMessage(delivery: {
  sent?: boolean;
  superseded?: boolean;
  message?: string | null;
}) {
  if (delivery.superseded)
    return delivery.message || t("De uitnodiging is intussen gewijzigd. Controleer de actuele uitnodiging in het klantdossier.");
  return delivery.sent
    ? t("Uitnodiging verstuurd.")
    : t("Verzending is niet bevestigd. Volg de uitnodiging op in het klantdossier.");
}
export async function createCustomerActivationLink(
  customerId: string,
  userId: string,
  body: CustomerMutation,
) {
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      activation_link: z.string().url(),
      expires_at: z.string(),
      revision,
    }),
    await apiRequest(
      `${path(customerId)}/users/${id(userId)}/activation-link`,
      { method: "POST", body: JSON.stringify(mutation(body)) },
    ),
  );
}
export async function activateCustomerUser(
  customerId: string,
  userId: string,
  body: CustomerMutation,
) {
  return parseCustomerResponse(
    z.object({ ok: z.literal(true), revision }),
    await apiRequest(`${path(customerId)}/users/${id(userId)}/activate`, {
      method: "POST",
      body: JSON.stringify(mutation(body)),
    }),
  );
}
export async function getCustomerProjects(customerId: string) {
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      items: z.array(
        z.object({
          id: z.string(),
          name: nullableText.optional(),
          project_number: nullableText.optional(),
          client_name: nullableText.optional(),
          status: nullableText.optional(),
          exc_class: z.union([z.string(), z.number()]).nullable().optional(),
          created_at: nullableText.optional(),
        }),
      ),
    }),
    await apiRequest(`${path(customerId)}/projects`),
  );
}
export async function getCustomerMail(customerId: string) {
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      runtime: z.object({
        provider: nullableText,
        configured: z.boolean().nullable(),
        sender: nullableText,
        status: nullableText,
      }),
      invitations: z.array(userSchema),
      checked_at: z.string(),
    }),
    await apiRequest(`${path(customerId)}/mail`),
  );
}
export async function startSupportSession(
  customerId: string,
  body: CustomerMutation & { duration_minutes: number },
) {
  return parseCustomerResponse(
    z.object({ ok: z.literal(true), session: supportSessionSchema, revision }),
    await apiRequest(`${path(customerId)}/support-sessions`, {
      method: "POST",
      body: JSON.stringify({ ...body, ...mutation(body) }),
    }),
  );
}
export async function endSupportSession(
  customerId: string,
  sessionId: string,
  reason = t("Ondersteuningssessie beëindigd"),
) {
  return parseCustomerResponse(
    z.object({ ok: z.literal(true) }),
    await apiRequest(`${path(customerId)}/support-sessions/${id(sessionId)}`, {
      method: "DELETE",
      body: JSON.stringify({ reason }),
    }),
  );
}

export const customerStatusLabel = (status: string) =>
  ({
    active: t("Actief"),
    trial: t("Proefperiode"),
    trialing: t("Proefperiode"),
    past_due: t("Betaling controleren"),
    pending_payment: t("Betaling in behandeling"),
    suspended: t("Gepauzeerd"),
    cancelled: t("Beëindigd"),
    canceled: t("Beëindigd"),
    expired: t("Verlopen"),
    inactive: t("Niet actief"),
  })[status] ?? status;
export const invitationStatusLabel = (status: string) =>
  ({
    draft: t("Nog niet verstuurd"),
    sending: t("Verzending in behandeling"),
    sent: t("Verstuurd"),
    link_created: t("Activatielink aangemaakt"),
    accepted: t("Geaccepteerd"),
    expired: t("Verlopen"),
    failed: t("Verzending mislukt"),
    revoked: t("Ingetrokken"),
    not_required: t("Bestaand account"),
  })[status] ?? status;
