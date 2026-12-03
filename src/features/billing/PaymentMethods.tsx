import { t, useLanguage } from '@/i18n';
import { useQuery } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import { getCheckoutPaymentMethods } from '@/api/billing';

const icons = new Set(['ideal', 'directdebit', 'creditcard', 'paypal', 'wero']);
export function PaymentMethods({ amountCents, currency }: { amountCents: number; currency: string }) {
  useLanguage();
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
      <h3><LockKeyhole size={18} aria-hidden="true" />{t(" Veilig betalen via Mollie")}</h3>
      <p>{methods.isPending ? t("Beschikbare betaalmethoden ophalen…") : available.length ? t("Kies bij Mollie hoe je de eerste termijn betaalt.") : t("De beschikbare betaalmethoden worden bij Mollie getoond.")}</p>
      {available.length ? (
        <div className="wi-payment-badges">
          {available.map((method) => <span className="wi-payment-badge" key={method.id}>
            {icons.has(method.id) ? <img src={`/media/payments/${method.id}.svg`} width={48} height={32} alt="" /> : null}
            <strong>{method.id === 'directdebit' ? t('SEPA-incasso') : method.id === 'creditcard' ? t('Creditcard') : method.id === 'banktransfer' ? t('Bankoverschrijving') : method.name}</strong>
          </span>)}
        </div>
      ) : null}
      {sepa ? <p className="wi-sepa-note"><img src="/media/payments/directdebit.svg" alt="" width={44} height={28} /><span><strong>{t("Volgende termijnen via SEPA-incasso")}</strong><br />{t("Bij betaling via iDEAL | Wero geef je toestemming voor de vervolgtermijnen vanaf dezelfde rekening.")}</span></p> : null}
      {methods.data?.provider_mode === 'test' ? <p>{t("Testomgeving: er wordt geen echt bedrag afgeschreven.")}</p> : null}
    </div>
  );
}
