import { useQuery } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import { getCheckoutPaymentMethods } from '@/api/billing';

const icons = new Set(['ideal', 'directdebit', 'creditcard', 'paypal', 'wero']);
export function PaymentMethods({ amountCents, currency }: { amountCents: number; currency: string }) {
  const methods = useQuery({
    queryKey: ['checkout-payment-methods', amountCents, currency],
    queryFn: () => getCheckoutPaymentMethods(amountCents, currency),
    staleTime: 45_000,
    retry: false,
  });
  const available = methods.data?.available ? methods.data.methods : [];
  const sepa = available.some((method) => method.recurring_method === 'directdebit');
  return (
    <div className="wi-checkout-methods" aria-live="polite">
      <h3><LockKeyhole size={18} aria-hidden="true" /> Veilig betalen via Mollie</h3>
      <p>{methods.isPending ? 'Beschikbare betaalmethoden ophalen…' : available.length ? 'Kies bij Mollie hoe je de eerste termijn betaalt.' : 'De beschikbare betaalmethoden worden bij Mollie getoond.'}</p>
      {available.length ? (
        <div className="wi-payment-badges">
          {available.map((method) => <span className="wi-payment-badge" key={method.id}>
            {icons.has(method.id) ? <img src={`/media/payments/${method.id}.svg`} width={48} height={32} alt="" /> : null}
            <strong>{method.name}</strong>
          </span>)}
        </div>
      ) : null}
      {sepa ? <p className="wi-sepa-note"><img src="/media/payments/directdebit.svg" alt="" width={44} height={28} /><span><strong>Volgende termijnen via SEPA-incasso</strong><br />Bij betaling via iDEAL | Wero geef je toestemming voor de vervolgtermijnen vanaf dezelfde rekening.</span></p> : null}
      {methods.data?.provider_mode === 'test' ? <p>Testomgeving: er wordt geen echt bedrag afgeschreven.</p> : null}
    </div>
  );
}
