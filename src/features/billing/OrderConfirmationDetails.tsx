import { useState } from 'react';
import { saveBillingOrderProof, type BillingCheckoutResponse } from '@/api/billing';
import { Button } from '@/components/ui/Button';
import { Notice, date } from '@/features/superadmin/customers/customer-ui';
import { LegalDocuments } from './LegalDocuments';

export function OrderConfirmationDetails({ payment }: { payment: BillingCheckoutResponse }) {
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
    return <p className="customer-alert" role="alert">Het bestelbewijs en de voorwaarden sluiten niet aan. Laat deze bestelling controleren.</p>;
  }
  return <section className="wi-order-confirmation" aria-label="Bestelbevestiging en voorwaarden">
    <h3>Bestelbevestiging en voorwaarden</h3>
    <p>Akkoord vastgelegd op {date(acceptance.accepted_at)} · versie {acceptance.version}.</p>
    {confirmation && <>
      <p>{confirmation.status === 'provider_accepted'
        ? 'De maildienst heeft de bestelbevestiging aangenomen.'
        : confirmation.status === 'failed' || confirmation.status === 'unknown'
          ? 'De verzending van de bestelbevestiging vraagt controle. Neem contact op met uw beheerder; start geen tweede betaling.'
          : 'De bestelbevestiging wordt voorbereid.'}</p>
      <p>{payment.provider_subscription_ready && confirmation.first_charge_date
        ? `De eerste vervolgbetaling is gepland op ${date(confirmation.first_charge_date)}. De vastgelegde planning staat in het bestelbewijs.`
        : payment.provider_subscription_ready
          ? 'De datum van de vervolgbetaling moet worden gecontroleerd. Neem contact op met uw beheerder.'
          : 'Automatische vervolgbetalingen starten pas nadat de bevestiging is verzonden en de aankondigingstermijn is gecontroleerd.'}</p>
    </>}
    <Notice error={error} />
    <Button variant="secondary" disabled={saving} onClick={() => void save()}>
      {saving ? 'Bestelbewijs ophalen…' : 'Bestelbewijs opslaan (JSON)'}
    </Button>
    <LegalDocuments legal={legal} />
  </section>;
}
