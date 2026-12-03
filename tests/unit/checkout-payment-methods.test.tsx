import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getCheckoutPaymentMethods } from '@/api/billing';
import { PaymentMethods } from '@/features/billing/PaymentMethods';

vi.mock('@/api/billing', () => ({ getCheckoutPaymentMethods: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function show(amountCents = 5900) {
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}><PaymentMethods amountCents={amountCents} currency="EUR" /></QueryClientProvider>);
}
it('shows only profile-verified first methods and the matching SEPA explanation', async () => {
  vi.mocked(getCheckoutPaymentMethods).mockResolvedValue({ok:true,provider_mode:'live',available:true,methods:[{id:'ideal',name:'iDEAL | Wero',image:null,recurring_method:'directdebit'}],recurring_methods:[{id:'directdebit',name:'SEPA-incasso',image:null}],message:null});
  show(59290);
  expect(await screen.findByText('iDEAL | Wero')).toBeInTheDocument();
  expect(screen.getByText('Volgende termijnen via SEPA-incasso')).toBeInTheDocument();
  expect(screen.queryByText('Creditcard')).not.toBeInTheDocument();
  expect(getCheckoutPaymentMethods).toHaveBeenCalledWith(59290,'EUR');
});
it('keeps unavailable provider choices out of the checkout when metadata fails', async () => {
  vi.mocked(getCheckoutPaymentMethods).mockRejectedValue(new Error('offline'));
  show();
  expect(await screen.findByText('De beschikbare betaalmethoden worden bij Mollie getoond.')).toBeInTheDocument();
  expect(screen.queryByText('iDEAL | Wero')).not.toBeInTheDocument();
  expect(screen.queryByText('Volgende termijnen via SEPA-incasso')).not.toBeInTheDocument();
});
it('does not describe SEPA as the recurring route for a card-only profile', async () => {
  vi.mocked(getCheckoutPaymentMethods).mockResolvedValue({ok:true,provider_mode:'test',available:true,methods:[{id:'creditcard',name:'Creditcard',image:null,recurring_method:'creditcard'}],recurring_methods:[{id:'creditcard',name:'Creditcard',image:null}],message:null});
  show();
  expect(await screen.findByText('Creditcard')).toBeInTheDocument();
  expect(screen.queryByText('Volgende termijnen via SEPA-incasso')).not.toBeInTheDocument();
  expect(screen.getByText('Testomgeving: er wordt geen echt bedrag afgeschreven.')).toBeInTheDocument();
});
