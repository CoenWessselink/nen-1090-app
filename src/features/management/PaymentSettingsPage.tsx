import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Info, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getPlatformBillingSettings, type PlatformBillingSettings } from '@/api/platformBillingSettings';
import { useSession } from '@/app/session/SessionContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/Button';
import { State, money } from '@/features/superadmin/customers/customer-ui';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import { LegalDocuments } from '@/features/billing/LegalDocuments';
import BillingNoticesPanel from './BillingNoticesPanel';

const sellerFields = [
  ['name', 'Bedrijfsnaam verkoper'], ['email', 'Contactadres verkoper'],
  ['address', 'Adres'], ['kvk', 'Registratienummer'],
  ['vat_number', 'Btw-nummer'], ['iban', 'Rekeningnummer'],
] as const;

export default function PaymentSettingsPage() {
  const session = useSession();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  if (!session.hasPermission('tenants.read') || session.isImpersonating || supporting) {
    return <section className="wi-panel" role="alert">
      <h1>Betaalinstellingen niet beschikbaar</h1>
      <p>{supporting ? 'Stop de meekijksessie om de betaalinstellingen van het platform te bekijken.' : 'Deze instellingen zijn alleen beschikbaar voor de platformbeheerder.'}</p>
      <Link className="btn btn-secondary" to="/dashboard">Naar werkomgeving</Link>
    </section>;
  }
  return <PaymentSettingsContent key={session.user?.email} />;
}

function PaymentSettingsContent() {
  const session = useSession();
  const settings = useQuery({
    queryKey: ['platform-billing-settings', session.user?.email],
    queryFn: getPlatformBillingSettings,
    staleTime: 30_000,
  });
  return (
    <div className="wi-page" data-page="payment-settings">
      <PageHeader title="Betaalinstellingen" description="Verkopersgegevens, tarieven en de betaalomgeving van WeldInspectPro.">
        <Button variant="secondary" disabled={settings.isFetching} onClick={() => void settings.refetch()}>
          <RefreshCw size={16} aria-hidden="true" /> {settings.isFetching ? 'Controleren…' : 'Opnieuw controleren'}
        </Button>
      </PageHeader>
      <State loading={settings.isPending} error={settings.error} onRetry={() => void settings.refetch()}>
        {settings.data && <PaymentConfiguration settings={settings.data} />}
      </State>
      <BillingNoticesPanel />
    </div>
  );
}

function PaymentConfiguration({ settings }: { settings: PlatformBillingSettings }) {
  const { provider } = settings;
  const title = provider.recovery_mode ? 'Betalen is tijdelijk geblokkeerd' : !settings.checkout_configured ? 'Betaalomgeving nog niet compleet' : provider.mode === 'test' ? 'Mollie-testomgeving ingesteld' : 'Mollie-liveomgeving ingesteld';
  return <>
    <section className={`management-notice${!settings.checkout_configured || provider.recovery_mode ? ' is-warning' : ''}`} aria-label="Betaalomgeving">
      <ShieldCheck size={22} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{provider.recovery_mode ? 'Nieuwe betalingen zijn uitgeschakeld zolang de herstelomgeving actief is.' : settings.checkout_configured ? 'De benodigde betaalinstellingen zijn aanwezig. Bekijk hieronder de actuele gegevens.' : 'Vul de ontbrekende betaal- en verkopersgegevens aan voordat klanten kunnen afrekenen.'}</p>
      </div>
    </section>
    {settings.issues.length > 0 && <section className="wi-panel management-section" aria-labelledby="payment-attention-title">
      <h2 id="payment-attention-title">Nog te regelen</h2>
      <ul className="customer-action-list">{settings.issues.map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.message}</li>)}</ul>
    </section>}
    <section className="wi-panel management-section">
      <div className="management-card-header"><h2>Verkoper en factuurgegevens</h2><p>De vastgelegde gegevens voor online betalen en facturen.</p></div>
      <div className="customer-form-grid">
        {sellerFields.map(([key, label]) => <label key={key}>{label}<input className="input" value={settings.seller[key] || ''} placeholder="Nog niet ingesteld" readOnly /></label>)}
        <label>Versie verkoopvoorwaarden<input className="input" value={settings.terms.version || ''} placeholder="Niet vastgelegd" readOnly /></label>
        <label>Verkoopvoorwaarden<input className="input" value={settings.terms.url || ''} placeholder="Nog niet ingesteld" readOnly /></label>
      </div>
      {settings.terms.url?.startsWith('https://') && <p><a href={settings.terms.url} target="_blank" rel="noopener noreferrer" className="customer-link">Verkoopvoorwaarden bekijken <ExternalLink size={14} aria-hidden="true" /></a></p>}
      {settings.legal && <LegalDocuments legal={settings.legal} />}
      <div className="management-section">
        <h2>Abonnementen</h2>
        <p className="customer-subtle">Publieke tarieven per gebruiker. Inclusief en exclusief btw staan afzonderlijk vermeld.</p>
        <div className="management-plan-grid">{settings.public_plans.map((plan) => <article className="management-plan" key={plan.billing_cycle}>
          <h3>{plan.billing_cycle === 'monthly' ? 'Maandabonnement' : 'Jaarabonnement'}</h3>
          <div className="management-plan-price">{money(plan.total_cents)}</div>
          <p>inclusief btw per gebruiker per {plan.billing_cycle === 'monthly' ? 'maand' : 'jaar'}</p>
          <dl className="management-status-list">
            <div><dt>Exclusief btw</dt><dd>{money(plan.subtotal_cents)}</dd></div>
            <div><dt>Btw ({plan.vat_percent}%)</dt><dd>{money(plan.vat_cents)}</dd></div>
          </dl>
        </article>)}</div>
        {!settings.public_plans.length && <p>De publieke tarieven konden niet worden vastgesteld. Controleer de melding hierboven.</p>}
      </div>
    </section>
    <section className="wi-panel management-section">
      <div className="management-card-header"><h2>Mollie en betaalstatus</h2><p>Configuratie, betalingen en incassomachtigingen hebben elk een eigen status.</p></div>
      <dl className="management-status-list">
        <div><dt>Betaalprovider</dt><dd>Mollie</dd></div>
        <div><dt>Omgeving</dt><dd>{provider.mode === 'live' ? 'Live' : provider.mode === 'test' ? 'Test' : 'Niet ingesteld'}</dd></div>
        <div><dt>Betaalconfiguratie</dt><dd>{settings.checkout_configured ? 'Compleet' : 'Nog niet compleet'}</dd></div>
        <div><dt>Geslaagde betaling</dt><dd>Bekijk de bevestigde betaalstatus bij de klant.</dd></div>
        <div><dt>Terugkerende betaling</dt><dd>{settings.recurring.implementation_available ? 'Na een bevestigde betaling, geldige machtiging en tijdige aankondiging.' : 'Nog niet beschikbaar'}</dd></div>
        <div><dt>Bestelbevestigingen</dt><dd>{settings.confirmation?.configured ? 'Verzenddienst ingesteld; bekijk de afzonderlijke verzendstatus hieronder.' : 'Verzendinstellingen nog te controleren.'}</dd></div>
        <div><dt>Aankondiging vervolgbetaling</dt><dd>Minimaal veertien kalenderdagen vóór de eerste vervolgbetaling.</dd></div>
      </dl>
      <p className="customer-subtle"><Info size={15} aria-hidden="true" /> Deze pagina leest de opgeslagen instellingen. Een werkende livebetaling of incasso wordt hier niet automatisch als getest aangemerkt.</p>
      <div className="management-settings-actions">
        <a className="btn btn-primary" href={provider.dashboard_url} target="_blank" rel="noopener noreferrer">Mollie openen <ExternalLink size={16} aria-hidden="true" /></a>
        <Link className="btn btn-secondary" to="/superadmin/invoices">Betaalbeheer</Link>
      </div>
    </section>
    <section className="wi-panel management-section">
      <div className="management-card-header"><h2>Bestaande klantafspraken</h2><p>Afgesproken klanttarieven worden in het betreffende klantdossier beheerd.</p></div>
      <dl className="management-status-list">{settings.tenant_prices.map((price) => <div key={price.billing_cycle}><dt>{price.billing_cycle === 'monthly' ? 'Standaard maandtarief' : 'Standaard jaartarief'}</dt><dd>{price.unit_amount_cents == null ? 'Geen algemeen tarief ingesteld' : `${money(price.unit_amount_cents)} exclusief btw per gebruiker`}</dd></div>)}</dl>
      <div className="management-settings-actions"><Link className="btn btn-secondary" to="/superadmin/klanten">Klantafspraken bekijken</Link></div>
    </section>
  </>;
}
