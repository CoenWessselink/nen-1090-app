import { useState } from 'react';
import { saveBillingOrderProof, type BillingCheckoutResponse } from '@/api/billing';
import { Button } from '@/components/ui/Button';
import { Notice, date } from '@/features/superadmin/customers/customer-ui';
import { t, useLanguage } from '@/i18n';
import { LegalDocuments } from './LegalDocuments';

export function OrderConfirmationDetails({ payment }: { payment: BillingCheckoutResponse }) {
  useLanguage();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const confirmation = payment.confirmation;
  const acceptance = payment.legal_acceptance;
  const legal = payment.legal;
  async function save() {
    setSaving(true);
    setError(null);
    try { await saveBillingOrderProof(payment.payment_id); }
    catch (failure) { setError(failure); }
    finally { setSaving(false); }
  }
  if (!legal || !acceptance) return null;
  if (acceptance.version !== legal.version || acceptance.manifest_sha256 !== legal.manifest_sha256) {
    return <p className="customer-alert" role="alert">{t('Het bestelbewijs en de voorwaarden sluiten niet aan. Laat deze bestelling controleren.')}</p>;
  }
  return <section className="wi-order-confirmation" aria-label={t('Bestelbevestiging en voorwaarden')}>
    <h3>{t('Bestelbevestiging en voorwaarden')}</h3>
    <p>{t('Akkoord vastgelegd op {date} · versie {version}.', { date: date(acceptance.accepted_at), version: acceptance.version })}</p>
    {confirmation && <>
      <p>{confirmation.status === 'provider_accepted'
        ? t('De maildienst heeft de bestelbevestiging aangenomen.')
        : confirmation.status === 'failed' || confirmation.status === 'unknown'
          ? t('De verzending van de bestelbevestiging vraagt controle. Neem contact op met uw beheerder; start geen tweede betaling.')
          : t('De bestelbevestiging wordt voorbereid.')}</p>
      <p>{payment.provider_subscription_ready && confirmation.first_charge_date
        ? t('De eerste vervolgbetaling is gepland op {date}. De vastgelegde planning staat in het bestelbewijs.', { date: date(confirmation.first_charge_date) })
        : payment.provider_subscription_ready
          ? t('De datum van de vervolgbetaling moet worden gecontroleerd. Neem contact op met uw beheerder.')
          : t('Automatische vervolgbetalingen starten pas nadat de bevestiging is verzonden en de aankondigingstermijn is gecontroleerd.')}</p>
    </>}
    <Notice error={error} />
    <Button variant="secondary" disabled={saving} onClick={() => void save()}>
      {saving ? t('Bestelbewijs ophalen…') : t('Bestelbewijs opslaan (JSON)')}
    </Button>
    <LegalDocuments legal={legal} />
  </section>;
}
