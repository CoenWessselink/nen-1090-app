import type { BillingQuote, CustomerBillingStatus } from '../../src/api/billing';
import { legalFixture } from './legal';

// Explicit API-contract examples. These are controlled UI data, not evidence
// of an authenticated account, provider charge or bank settlement.
export const catalogueCases = [
  { cycle: 'monthly', seats: 1, unitNet: 4876, unitGross: 5900, subtotal: 4876, vat: 1024, total: 5900 },
  { cycle: 'monthly', seats: 3, unitNet: 4876, unitGross: 5900, subtotal: 14628, vat: 3072, total: 17700 },
  { cycle: 'monthly', seats: 20, unitNet: 4876, unitGross: 5900, subtotal: 97521, vat: 20479, total: 118000 },
  { cycle: 'yearly', seats: 1, unitNet: 49000, unitGross: 59290, subtotal: 49000, vat: 10290, total: 59290 },
  { cycle: 'yearly', seats: 3, unitNet: 49000, unitGross: 59290, subtotal: 147000, vat: 30870, total: 177870 },
  { cycle: 'yearly', seats: 20, unitNet: 49000, unitGross: 59290, subtotal: 980000, vat: 205800, total: 1185800 },
] as const;

export function catalogueQuoteFixture(example: typeof catalogueCases[number]) {
  return {
    ok: true, seats: example.seats, billing_cycle: example.cycle,
    plan_code: 'professional', plan_name: 'Professional',
    unit_amount_cents: example.unitNet, unit_gross_cents: example.unitGross,
    subtotal_cents: example.subtotal, vat_percent: 21, vat_cents: example.vat,
    total_cents: example.total, currency: 'EUR',
    pricing_source: 'public_catalogue', pricing_basis: 'gross', revision: 1,
    legal: legalFixture(),
  } satisfies BillingQuote;
}

export function cataloguePlansFixture() {
  return {
    ok: true, plans: catalogueCases.filter(example => example.seats === 1).map(example => ({
      billing_cycle: example.cycle, unit_amount_cents: example.unitNet,
      unit_gross_cents: example.unitGross, pricing_source: 'public_catalogue', pricing_basis: 'gross',
    })),
    terms_url: legalFixture().documents[0].url, legal: legalFixture(),
    checkout_configured: true, revision: 1,
  };
}

export function trialBillingFixture(): CustomerBillingStatus {
  return {
    ok: true, tenant_id: 'c41b1ed3-1d5e-4411-a769-89e70e22bc46',
    tenant_name: 'Catalogue · UI-contractcontrole', tenant_status: 'trial',
    access_mode: 'full_access', revision: 1, users_count: 1,
    subscription: {
      plan_code: null, plan_name: null, status: 'trial', seats: 1,
      amount_cents: null, currency: 'EUR', billing_cycle: null,
      current_period_start: null, current_period_end: null, trial_ends_at: null,
      provider_subscription_id: null, revision: 1,
    },
  };
}
