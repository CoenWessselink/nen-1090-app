import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, apiRequest } from '@/api/client';
import { billingNoticesSchema, getBillingNotices, retryBillingNotice, type BillingNotice } from '@/api/billingNotices';
import BillingNoticesPanel from '@/features/management/BillingNoticesPanel';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';

const context = vi.hoisted(() => ({ permitted: true, impersonating: false }));
vi.mock('@/app/session/SessionContext', () => ({
  useSession: () => ({
    user: { email: 'platform@example.test', tenant: 'Platform', tenantId: 'platform-a', role: 'platform_admin' },
    isAuthenticated: true,
    isImpersonating: context.impersonating,
    hasPermission: (permission: string) => permission === 'tenants.read' && context.permitted,
  }),
}));
vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  apiRequest: vi.fn(),
}));

const notice: BillingNotice = {
  checkout_id: '10000000-0000-4000-8000-000000000001',
  tenant_id: '20000000-0000-4000-8000-000000000001',
  notification_id: '30000000-0000-4000-8000-000000000001',
  company_name: 'Voorbeeld Lasbedrijf',
  recipient_email: 'facturen@example.test',
  status: 'failed',
  provider: 'resend',
  delivery_confirmed: false,
  provider_id: null,
  attempts: 1,
  provider_attempts: 1,
  first_attempt_at: '2026-12-03T09:00:00+00:00',
  last_attempt_at: '2026-12-03T09:00:00+00:00',
  provider_accepted_at: null,
  created_at: '2026-12-03T08:59:00+00:00',
  first_charge_date: '2027-01-03',
  notice_days: 14,
  legal_version: '2026-12-03.1',
  error_code: 'PROVIDER_UNAVAILABLE',
  last_failure_code: 'PROVIDER_UNAVAILABLE',
  last_failure_at: '2026-12-03T09:00:00+00:00',
  retry_allowed: true,
  retry_block_reason: null,
};
const accepted: BillingNotice = {
  ...notice, status: 'provider_accepted', attempts: 2, provider_attempts: 2,
  provider_accepted_at: '2026-12-03T09:15:00Z', provider_id: 'resend-reference',
  error_code: null, retry_allowed: false, retry_block_reason: 'already_accepted',
};
const payment = {
  ok: true, payment_id: notice.checkout_id, status: 'paid', checkout_url: null,
  amount_cents: 5900, currency: 'EUR', seats: 1, billing_cycle: 'monthly',
  error_code: null, provider_subscription_ready: true,
};
const retryResult = { ok: true, notification: accepted, payment };
const request = vi.mocked(apiRequest);
const posts = () => request.mock.calls.filter(([, init]) => init?.method === 'POST');

beforeEach(() => {
  context.permitted = true;
  context.impersonating = false;
  useSupportSessionStore.getState().clear();
  request.mockReset().mockResolvedValue({ ok: true, items: [notice] });
});

function renderPanel() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><BillingNoticesPanel /></QueryClientProvider>);
  return cache;
}

async function prepareRetry(reason = 'Handmatige controle afgerond') {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Herhalen bekijken' }));
  const form = screen.getByRole('form', { name: 'Herhalen van bestelbevestiging bevestigen' });
  await user.type(within(form).getByRole('textbox', { name: 'Reden voor herhalen' }), reason);
  return { user, form, confirm: within(form).getByRole('button', { name: 'Bevestigen en verzending herhalen' }) };
}

it('loads a read-only empty outbox without offering a send action', async () => {
  request.mockResolvedValue({ ok: true, items: [] });
  renderPanel();
  expect(await screen.findByText('Er staan nog geen bestelbevestigingen in het verzendoverzicht.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
  expect(posts()).toHaveLength(0);
});

it('requires a concrete recipient, order, reason and explicit confirmation; cancel sends nothing', async () => {
  renderPanel();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Herhalen bekijken' }));
  const form = screen.getByRole('form', { name: 'Herhalen van bestelbevestiging bevestigen' });
  expect(within(form).getByText('facturen@example.test')).toBeInTheDocument();
  expect(within(form).getByText(notice.checkout_id)).toBeInTheDocument();
  expect(within(form).getByText('Voorbeeld Lasbedrijf')).toBeInTheDocument();
  const confirm = within(form).getByRole('button', { name: 'Bevestigen en verzending herhalen' });
  const reason = within(form).getByRole('textbox', { name: 'Reden voor herhalen' });
  expect(confirm).toBeDisabled();
  await user.type(reason, '  a  ');
  expect(confirm).toBeDisabled();
  expect(posts()).toHaveLength(0);
  await user.click(within(form).getByRole('button', { name: 'Annuleren' }));
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(posts()).toHaveLength(0);
});

it('sends one explicit retry, blocks duplicate submits, then reads the actual server status', async () => {
  let submitted = false;
  let resolve!: (value: typeof retryResult) => void;
  const deferred = new Promise<typeof retryResult>((done) => { resolve = done; });
  request.mockImplementation(async (_path, init) => {
    if (init?.method === 'POST') { submitted = true; return deferred; }
    return { ok: true, items: [submitted ? accepted : notice] };
  });
  renderPanel();
  const { form, confirm } = await prepareRetry('  Provideruitkomst gecontroleerd  ');
  expect(posts()).toHaveLength(0);
  act(() => { fireEvent.submit(form); fireEvent.submit(form); });
  expect(posts()).toHaveLength(1);
  expect(posts()[0]).toEqual([
    `/superadmin/billing/notices/${notice.checkout_id}/retry`,
    { method: 'POST', body: JSON.stringify({ reason: 'Provideruitkomst gecontroleerd' }), timeoutMs: 35000 },
  ]);
  expect(confirm).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Annuleren' })).toBeDisabled();
  await act(async () => resolve(retryResult));
  const row = await screen.findByRole('article', { name: 'Bestelbevestiging Voorbeeld Lasbedrijf' });
  expect(within(row).getByText('Door Resend geaccepteerd')).toBeInTheDocument();
  expect(screen.getByText(/Herhaalverzoek verwerkt/)).toHaveTextContent('geen bewijs van bezorging in de inbox');
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
  expect(request.mock.calls.filter(([, init]) => init?.method !== 'POST')).toHaveLength(2);
});

it('never offers another mail for provider-accepted records, even with an inconsistent retry flag', async () => {
  request.mockResolvedValue({ ok: true, items: [{ ...accepted, retry_allowed: true, retry_block_reason: null }] });
  renderPanel();
  const row = await screen.findByRole('article', { name: 'Bestelbevestiging Voorbeeld Lasbedrijf' });
  expect(within(row).getByText('Door Resend geaccepteerd')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
  expect(screen.getByText(/Een bericht dat Resend heeft geaccepteerd/)).toHaveTextContent('nog geen bewezen inboxbezorging');
  expect(posts()).toHaveLength(0);
});

it('does not silently retarget an open confirmation after a recipient or status change', async () => {
  const cache = renderPanel();
  const { form, confirm } = await prepareRetry();
  act(() => cache.setQueryData(['platform-billing-notices', 'platform@example.test', '', 0], {
    ok: true, items: [{ ...notice, recipient_email: 'gewijzigd@example.test', attempts: 2 }],
  }));
  expect(await screen.findByText(/Annuleer deze bevestiging en controleer de actuele gegevens/)).toBeInTheDocument();
  expect(confirm).toBeDisabled();
  expect(within(form).getByText('facturen@example.test')).toBeInTheDocument();
  fireEvent.submit(form);
  expect(posts()).toHaveLength(0);
});

it('refreshes after a conflict and respects the new server block instead of retrying automatically', async () => {
  let submitted = false;
  request.mockImplementation(async (_path, init) => {
    if (init?.method === 'POST') {
      submitted = true;
      throw new ApiError('Herhalen geweigerd', 409, { detail: { code: 'BILLING_CONFIRMATION_RETRY_REFUSED', reason: 'idempotency_window_expired' } });
    }
    return { ok: true, items: [{ ...notice, ...(submitted ? { status: 'unknown', retry_allowed: false, retry_block_reason: 'idempotency_window_expired' } : {}) }] };
  });
  renderPanel();
  const { user, confirm } = await prepareRetry();
  await user.click(confirm);
  expect(await screen.findByText(/Herhalen is geweigerd/)).toHaveTextContent('termijn voor veilig herhalen is verstreken');
  await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
  expect(posts()).toHaveLength(1);
  expect(request.mock.calls.filter(([, init]) => init?.method !== 'POST')).toHaveLength(2);
});

it('keeps sending blocked when both a mutation times out and its follow-up status read fails', async () => {
  let submitted = false;
  request.mockImplementation(async (_path, init) => {
    if (init?.method === 'POST') {
      submitted = true;
      throw new ApiError('Time-out', 0, { code: 'REQUEST_TIMEOUT' });
    }
    if (submitted) throw new ApiError('Status tijdelijk niet beschikbaar', 503);
    return { ok: true, items: [notice] };
  });
  renderPanel();
  const { user, confirm } = await prepareRetry();
  await user.click(confirm);
  expect(await screen.findByText('Gegevens niet beschikbaar')).toBeInTheDocument();
  expect(screen.getByText(/Een eerdere poging kan al door Resend zijn geaccepteerd/)).toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
  expect(posts()).toHaveLength(1);
});

it('keeps incomplete records visible for investigation without a retry action', async () => {
  request.mockResolvedValue({ ok: true, items: [{ ...notice, recipient_email: null, first_charge_date: null, legal_version: null }] });
  renderPanel();
  expect(await screen.findByText('Controleren: ontvanger ontbreekt')).toBeInTheDocument();
  expect(screen.getByText('Controleren: datum ontbreekt')).toBeInTheDocument();
  expect(screen.getByText('Controleren: versie ontbreekt')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
});

it('pages through the outbox and resets pagination when filtering, without sending mail', async () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ ...notice, checkout_id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}` }));
  request.mockImplementation(async (path) => ({ ok: true, items: String(path).includes('offset=10') ? [] : items }));
  renderPanel();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Volgende' }));
  expect(await screen.findByText('Geen verdere bestelbevestigingen.')).toBeInTheDocument();
  expect(screen.getByText('Pagina 2')).toBeInTheDocument();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Verzendstatus' }), 'failed');
  await screen.findByText('Pagina 1');
  expect(request).toHaveBeenLastCalledWith('/superadmin/billing/notices?limit=10&offset=0&status=failed', expect.any(Object));
  expect(posts()).toHaveLength(0);
});

it.each(['tenant', 'impersonation', 'support'])('does not load or expose private notices in %s context', (mode) => {
  if (mode === 'tenant') context.permitted = false;
  if (mode === 'impersonation') context.impersonating = true;
  if (mode === 'support') useSupportSessionStore.getState().start({ id: 'support-a', tenant_id: 'customer-a', tenant_name: 'Supportklant', mode: 'read_only', expires_at: '2099-01-01T00:00:00Z' });
  renderPanel();
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByText('Bestelbevestigingen')).not.toBeInTheDocument();
});

it('removes private recipients and a pending confirmation when a support session starts', async () => {
  renderPanel();
  await prepareRetry();
  request.mockClear();
  act(() => useSupportSessionStore.getState().start({ id: 'support-a', tenant_id: 'customer-a', tenant_name: 'Supportklant', mode: 'read_only', expires_at: '2099-01-01T00:00:00Z' }));
  expect(screen.queryByText('facturen@example.test')).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('rejects invented delivery proof, duplicate targets and invalid response data before exposing actions', async () => {
  expect(billingNoticesSchema.safeParse({ ok: true, items: [{ ...notice, delivery_confirmed: true }] }).success).toBe(false);
  expect(billingNoticesSchema.safeParse({ ok: true, items: [notice, notice] }).success).toBe(false);
  request.mockResolvedValue({ ok: true, items: [{ ...notice, status: 'delivered' }] });
  await expect(getBillingNotices()).rejects.toThrow('onvolledig of sluiten niet aan');
  renderPanel();
  expect(await screen.findByText('Gegevens niet beschikbaar')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Herhalen bekijken' })).not.toBeInTheDocument();
});

it('validates retry input before any request and refuses a response for another order', async () => {
  await expect(retryBillingNotice(notice.checkout_id, '  a ')).rejects.toThrow();
  await expect(retryBillingNotice('../other-order', 'Controle uitgevoerd')).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValue({ ...retryResult, payment: { ...payment, payment_id: '10000000-0000-4000-8000-000000000099' } });
  await expect(retryBillingNotice(notice.checkout_id, 'Controle uitgevoerd')).rejects.toThrow('niet aan deze bestelling');
});
