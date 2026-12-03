import { z } from 'zod';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const legalVersionSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);

function isLegalUrl(value: string) {
  try {
    const url = new URL(value);
    return url.origin === 'https://weldinspectpro.com'
      && !url.username && !url.password && !url.search && !url.hash
      && url.pathname.startsWith('/legal/versions/');
  } catch {
    return false;
  }
}

const documentUrl = z.string().url().refine(isLegalUrl, 'De vaste documentlink is ongeldig.');
export const legalDocumentSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: documentUrl,
  sha256: digest,
  download_url: documentUrl,
  download_sha256: digest,
});

export const legalSetSchema = z.object({
  version: legalVersionSchema.nullable(),
  manifest_sha256: digest.nullable(),
  manifest_url: documentUrl.nullable(),
  effective_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  documents: z.array(legalDocumentSchema),
  validated: z.boolean(),
  configured: z.boolean(),
}).superRefine((legal, context) => {
  if (!legal.validated && !legal.configured) return;
  const ids = legal.documents.map((document) => document.id);
  if (!legal.version || !legal.manifest_sha256 || !legal.manifest_url || !legal.effective_at
      || !ids.includes('terms') || !ids.includes('dpa') || new Set(ids).size !== ids.length
      || (legal.configured && !legal.validated)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'De voorwaarden zijn niet volledig bevestigd.' });
  }
  if (legal.version) {
    const prefix = `/legal/versions/${legal.version}/`;
    const urls = [legal.manifest_url, ...legal.documents.flatMap((document) => [document.url, document.download_url])];
    if (urls.some((url) => url && !new URL(url).pathname.startsWith(prefix))) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'De documentlinks horen niet bij de aangeboden versie.' });
    }
  }
});

export const legalAcceptanceSchema = z.object({
  version: legalVersionSchema,
  manifest_sha256: digest,
  accepted_at: z.string().datetime({ offset: true }),
  order_id: z.string().uuid(),
  accepted_quote_sha256: digest,
  accepted_terms: z.literal(true),
  accepted_business_order: z.literal(true),
  accepted_recurring_payment: z.literal(true),
});

export type LegalSet = z.infer<typeof legalSetSchema>;
export type LegalAcceptance = z.infer<typeof legalAcceptanceSchema>;

export function legalDocument(legal: LegalSet, id: string) {
  return legal.documents.find((document) => document.id === id);
}

export function canAcceptLegalSet(legal: LegalSet): boolean {
  return legal.configured && legal.validated && !!legal.version && !!legal.manifest_sha256;
}
