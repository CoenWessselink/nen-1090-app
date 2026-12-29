import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LoginPage from '@/features/auth/LoginPage';
import AccessCallbackPage from '@/features/auth/AccessCallbackPage';
import { accessSignInUrl } from '@/features/auth/access-flow';
import { getAccessMethods, exchangeAccessSession, requestLoginCode, startAccessSignIn } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuthStore } from '@/app/store/auth-store';

vi.mock('@/api/auth', () => ({ getAccessMethods: vi.fn(), exchangeAccessSession: vi.fn(),
  startAccessSignIn: vi.fn(), login: vi.fn(), requestLoginCode: vi.fn(), verifyLoginCode: vi.fn() }));

beforeEach(() => {
  vi.stubEnv('VITE_WELD_LOGIN_CODE', 'true');
  useAuthStore.getState().clearSession();
  vi.mocked(getAccessMethods).mockResolvedValue({ methods: [] });
});

it('advertises only configured methods while keeping both native sign-in methods', async () => {
  const { unmount } = render(<MemoryRouter><LoginPage /></MemoryRouter>);
  await waitFor(() => expect(getAccessMethods).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: 'Inloggen met wachtwoord' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Inloggen met e-mailcode' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Google/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /passkey/i })).toBeNull();
  unmount();
  vi.mocked(getAccessMethods).mockResolvedValue({ methods: [{ type: 'google', label: 'Google' }, { type: 'passkeys', label: 'Passkey' }] });
  render(<MemoryRouter><LoginPage /></MemoryRouter>);
  expect(await screen.findByRole('button', { name: /Google/ })).toBeVisible();
  expect(screen.getByRole('button', { name: /passkey/i })).toBeVisible();
});

it('renders the English method chooser in product order and carries a safe recovery destination', async () => {
  vi.mocked(getAccessMethods).mockResolvedValue({ methods: [
    { type: 'google', label: 'Google' }, { type: 'passkeys', label: 'Passkey' },
    { type: 'google', label: 'Duplicate Google' },
  ] });
  render(<MemoryRouter initialEntries={['/login?next=%2Fhelp&token=discard']}><LoginPage /></MemoryRouter>);
  expect(await screen.findByText('Kies hoe je wilt inloggen.')).toBeVisible();
  expect(await screen.findByRole('button', { name: 'Inloggen met passkey' })).toHaveClass('btn-primary');
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([
    'Inloggen met passkey', 'Inloggen met wachtwoord', 'Inloggen met Google', 'Inloggen met e-mailcode',
  ]);
  expect(screen.getByRole('link', { name: 'Wachtwoord vergeten?' })).toHaveAttribute('href', '/forgot-password?lang=nl&next=%2Fhelp');
  expect(screen.getByRole('link', { name: 'info@weldinspectpro.com' })).toHaveAttribute('href', 'mailto:info@weldinspectpro.com');
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(startAccessSignIn).not.toHaveBeenCalled();
  expect(requestLoginCode).not.toHaveBeenCalled();
});

it('keeps only the email address when switching between mail and code', async () => {
  render(<MemoryRouter initialEntries={['/login?email=reader%40example.test']}><LoginPage /></MemoryRouter>);
  await screen.findByText('Google en passkey zijn nu niet beschikbaar.');
  const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  choose('Inloggen met wachtwoord');
  expect(screen.getByRole('textbox', { name: 'E-mail' })).toHaveValue('reader@example.test');
  fireEvent.change(screen.getByLabelText('Wachtwoord'), { target: { value: 'sample-password' } });
  choose('Andere inlogmogelijkheden');
  choose('Inloggen met e-mailcode');
  expect(screen.getByRole('textbox', { name: 'E-mail' })).toHaveValue('reader@example.test');
  expect(screen.queryByLabelText('Wachtwoord')).toBeNull();
  expect(requestLoginCode).not.toHaveBeenCalled();
  choose('Andere inlogmogelijkheden');
  choose('Inloggen met wachtwoord');
  expect(screen.getByLabelText('Wachtwoord')).toHaveValue('');
});

it('hides the code route when disabled even if a provider is configured', async () => {
  vi.stubEnv('VITE_WELD_LOGIN_CODE', 'false');
  vi.mocked(getAccessMethods).mockResolvedValue({ methods: [{ type: 'google', label: 'Google' }] });
  render(<MemoryRouter><LoginPage /></MemoryRouter>);
  expect(await screen.findByRole('button', { name: 'Inloggen met Google' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Inloggen met wachtwoord' })).toHaveClass('btn-primary');
  expect(screen.queryByRole('button', { name: 'Inloggen met e-mailcode' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Inloggen met passkey' })).toBeNull();
});

it.each([['passkeys', 'Inloggen met passkey'], ['google', 'Inloggen met Google']] as const)(
  'starts just the chosen %s provider and leaves native choices usable after failure', async (type, name) => {
    vi.mocked(getAccessMethods).mockResolvedValue({ methods: [{ type, label: name }] });
    vi.mocked(startAccessSignIn).mockRejectedValueOnce(new Error('Fixture failure'));
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(startAccessSignIn).toHaveBeenCalledExactlyOnceWith(type);
    expect(screen.getByRole('button', { name: 'Inloggen met e-mailcode' })).toBeEnabled();
    expect(requestLoginCode).not.toHaveBeenCalled();
  },
);

it('binds the login URL to its exact same-origin callback and strips foreign continuations', () => {
  const response = { state: 'x'.repeat(43), login_path: '/auth/access/google' };
  const url = new URL(accessSignInUrl('google', response, '?next=https://attacker.test/&token=secret'), 'https://app.weldinspectpro.com');
  expect(url.pathname).toBe('/auth/access/google');
  expect(url.searchParams.get('next')).toBe('/dashboard');
  expect(url.searchParams.get('token')).toBeNull();
  expect(() => accessSignInUrl('google', { ...response, login_path: '//attacker.test' }, '')).toThrow();
  expect(() => accessSignInUrl('passkeys', response, '')).toThrow();
  expect(() => accessSignInUrl('google', { ...response, state: 'not-a-state' }, '')).toThrow();
  const checkout = new URL(accessSignInUrl('google', response, '?next=%2Fbilling%3Fseats%3D7'), 'https://app.weldinspectpro.com');
  expect(checkout.searchParams.get('next')).toBe('/billing?seats=7');
});

function callback(query: string) {
  render(<MemoryRouter initialEntries={['/auth/access/google?' + query]}><Routes>
    <Route path="/auth/access/:method" element={<AccessCallbackPage />} />
  </Routes></MemoryRouter>);
}

it('rejects unsolicited or malformed callbacks before an exchange', async () => {
  callback('state=bad');
  expect(await screen.findByText(/Je aanmelding kon niet worden bevestigd/)).toBeVisible();
  expect(exchangeAccessSession).not.toHaveBeenCalled();
  expect(useAuthStore.getState().token).toBeNull();
});

it('rechecks the chosen company and never creates a local session when access was revoked', async () => {
  vi.mocked(exchangeAccessSession)
    .mockRejectedValueOnce(new ApiError('Choose company', 409, { detail: { code: 'TENANT_SELECTION_REQUIRED', tenants: [
      { id: 'one', name: 'steel', display_name: 'Steel BV' }, { id: 'two', name: 'weld', display_name: 'Weld BV' },
    ] } }))
    .mockRejectedValueOnce(new ApiError('Revoked membership', 401));
  const state = 'x'.repeat(43);
  callback('state=' + state + '&next=%2Fprojecten%2F123');
  const select = await screen.findByRole('combobox', { name: 'Organisatie' });
  fireEvent.change(select, { target: { value: 'weld' } });
  fireEvent.click(screen.getByRole('button', { name: 'Inloggen' }));
  expect(await screen.findByText(/Je aanmelding kon niet worden bevestigd/)).toBeVisible();
  expect(exchangeAccessSession).toHaveBeenLastCalledWith({ method: 'google', state, tenant: 'weld' });
  expect(useAuthStore.getState().token).toBeNull();
  expect(window.localStorage.getItem('access_token')).toBeNull();
  expect(screen.getByRole('link', { name: 'Terug naar inloggen' })).toHaveAttribute('href', '/login?lang=nl&next=%2Fprojecten%2F123');
});
