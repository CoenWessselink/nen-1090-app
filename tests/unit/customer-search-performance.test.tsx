import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const list = vi.hoisted(() => vi.fn());
vi.mock('@/api/superadminCustomers', () => ({ listCustomers: list, createCustomer: vi.fn(), sendCustomerInvitation: vi.fn() }));
import CustomersPage from '@/features/superadmin/customers/CustomersPage';

beforeEach(() => {
  list.mockReset().mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0, generated_at: '2026-12-02T18:00:00Z' });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

it('keeps customer typing responsive and sends only the settled search with the current filters', async () => {
  const router = createMemoryRouter([{ path: '/superadmin/klanten', element: <CustomersPage /> }], { initialEntries: ['/superadmin/klanten?status=active&attention=true&offset=100'] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  await screen.findByText('Geen klanten gevonden');
  list.mockClear();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Klanten zoeken'), 'staalbouw');
  expect(new URLSearchParams(router.state.location.search).get('q')).toBe('staalbouw');
  expect(list).not.toHaveBeenCalled();
  await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
  expect(list).toHaveBeenCalledWith({ q: 'staalbouw', status: 'active', attention: true, offset: 0 }, expect.any(AbortSignal));
});
