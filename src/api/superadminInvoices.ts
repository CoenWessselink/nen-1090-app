import { t } from '@/i18n';
import { z } from "zod";
import { apiRequest } from "@/api/client";
import { parseCustomerResponse } from "@/api/superadminCustomers";

const text = z.string().nullable();
export const invoiceSchema = z
  .object({
    id: z.string().uuid(),
    tenant_id: z.string().uuid(),
    tenant_name: z.string(),
    number: z.string().min(1),
    status: z.string(),
    currency: z.string().length(3),
    company_name: z.string(),
    address: text,
    postcode: text,
    city: text,
    country: text,
    vat_number: text,
    kvk: text,
    email: text,
    subtotal_cents: z.number().int(),
    vat_cents: z.number().int(),
    total_cents: z.number().int(),
    balance_due_cents: z.number().int().nullable(),
    vat_percent: z.number().nullable(),
    issue_date: text,
    due_date: text,
    paid_at: text,
    sent_at: text,
    created_at: text,
    notes: text,
    revision: z.number().int().nonnegative(),
    lines: z.array(
      z.object({
        description: z.string(),
        quantity: z.number().positive(),
        unit_price_cents: z.number().int(),
        total_cents: z.number().int(),
      }),
    ),
    seller: z.object({
      name: text,
      address: text,
      email: text,
      vat_number: text,
      kvk: text,
      iban: text,
    }),
    send_status: z.string(),
    payment_status: z.string(),
    credit_invoice_id: text,
    source_invoice_id: text,
  })
  .superRefine((invoice, context) => {
    if (
      invoice.subtotal_cents + invoice.vat_cents !== invoice.total_cents ||
      (invoice.lines.length > 0 &&
        invoice.lines.reduce((sum, line) => sum + line.total_cents, 0) !==
          invoice.subtotal_cents)
    )
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: t("Factuurtotalen sluiten niet aan."),
      });
  });
export type Invoice = z.infer<typeof invoiceSchema>;
export type InvoiceInput = {
  tenant_id: string;
  company_name: string;
  address: string;
  postcode: string;
  city: string;
  country: string;
  vat_number: string;
  kvk: string;
  email: string | null;
  currency: string;
  vat_percent: number;
  issue_date: string;
  due_date: string;
  notes: string;
  lines: Array<{
    description: string;
    quantity: number;
    unit_price_cents: number;
  }>;
  reason: string;
  request_key?: string;
  expected_revision?: number;
};
const id = (value: string) =>
  encodeURIComponent(z.string().uuid().parse(value));
export async function listInvoices(
  params: { tenant_id?: string; search?: string; status?: string } = {},
) {
  const query = new URLSearchParams({ limit: "250" });
  Object.entries(params).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  return parseCustomerResponse(
    z.object({ ok: z.literal(true), items: z.array(invoiceSchema) }),
    await apiRequest(`/superadmin/invoices?${query}`),
  );
}
export async function getInvoice(invoiceId: string) {
  return parseCustomerResponse(
    invoiceSchema,
    await apiRequest(`/superadmin/invoices/${id(invoiceId)}`),
  );
}
export async function saveInvoice(input: InvoiceInput, invoiceId?: string) {
  return parseCustomerResponse(
    invoiceSchema,
    await apiRequest(
      `/superadmin/invoices${invoiceId ? `/${id(invoiceId)}` : ""}`,
      { method: invoiceId ? "PATCH" : "POST", body: JSON.stringify(input) },
    ),
  );
}
export async function invoiceAction(
  invoice: Invoice,
  action: "issue" | "send" | "credit" | "delete",
  reason: string,
) {
  if (reason.trim().length < 3)
    throw new Error(t("Vul een reden van minimaal 3 tekens in."));
  const result = await apiRequest(
    `/superadmin/invoices/${id(invoice.id)}${action === "delete" ? "" : `/${action}`}`,
    {
      method: action === "delete" ? "DELETE" : "POST",
      body: JSON.stringify({
        reason: reason.trim(),
        expected_revision: invoice.revision,
      }),
    },
  );
  if (action === "issue")
    return { invoice: parseCustomerResponse(invoiceSchema, result) };
  return parseCustomerResponse(
    z.object({
      ok: z.literal(true),
      invoice: invoiceSchema.optional(),
      credit_invoice: invoiceSchema.optional(),
      sent: z.boolean().optional(),
      refund_performed: z.boolean().optional(),
    }),
    result,
  );
}
export const invoiceStatusLabel = (status: string) =>
  ({
    draft: t("Concept"),
    issued: t("Uitgegeven"),
    sent: t("Verzonden"),
    overdue: t("Vervallen"),
    paid: t("Betaald"),
    credited: t("Gecrediteerd"),
    cancelled: t("Geannuleerd"),
  })[status] || status;
export const paymentStatusLabel = (status: string) =>
  ({
    paid: t("Betaald"),
    open: t("Openstaand"),
    credited: t("Gecrediteerd"),
    unknown: t("Niet bevestigd"),
  })[status] || status;
export function invoiceCSV(invoices: Invoice[]) {
  const cell = (value: unknown) => {
    const raw = String(value ?? "");
    return `"${(/^[=+@-]/.test(raw) ? "'" + raw : raw).replace(/"/g, '""')}"`;
  };
  const rows = [
    [
      t("Nummer"),
      t("Klant"),
      t("Datum"),
      t("Vervaldatum"),
      t("Valuta"),
      "Excl. btw",
      t("Btw"),
      "Incl. btw",
      t("Documentstatus"),
      t("Betaalstatus"),
    ],
    ...invoices.map((item) => [
      item.number,
      item.tenant_name,
      item.issue_date,
      item.due_date,
      item.currency,
      item.subtotal_cents / 100,
      item.vat_cents / 100,
      item.total_cents / 100,
      invoiceStatusLabel(item.status),
      paymentStatusLabel(item.payment_status),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob(
      ["\uFEFF", rows.map((row) => row.map(cell).join(";")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "facturen.csv";
  link.click();
  URL.revokeObjectURL(url);
}
