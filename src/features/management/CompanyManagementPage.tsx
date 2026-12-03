import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getTenantBillingStatus } from '@/api/billing';
import { getCompanySettings } from '@/api/settings';
import { useSession } from '@/app/session/SessionContext';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { CompanySettingsCard } from '@/features/instellingen/components/CompanySettingsCard';
import { HelpPage } from '@/features/help/HelpPage';
import { useSupportSessionStore } from '@/features/superadmin/customers/supportSessionStore';
import {
  CustomerBadge,
  Metric,
  State,
  date,
} from '@/features/superadmin/customers/customer-ui';
import {
  companyMemberStatusLabel,
  companyRoleLabel,
  getCompanyMembers,
} from './companyManagementApi';

function ManagementHeading({ title, description }: { title: string; description: string }) {
  return (
    <header className="customer-page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </header>
  );
}

function PermissionMessage() {
  return (
    <div className="wi-page" data-page="company-management-permission">
      <ManagementHeading title="Bedrijfsbeheer" description="Gegevens en toegang van je bedrijfsomgeving." />
      <ErrorState
        title="Deze pagina is voor de bedrijfsbeheerder"
        description="Je huidige rol geeft geen toegang tot dit onderdeel. Neem contact op met de beheerder van je organisatie."
      />
      <Link className="btn btn-secondary" to="/beheer">Terug naar overzicht</Link>
    </div>
  );
}

function CompanyOverview() {
  const session = useSession();
  const tenantId = String(session.user?.tenantId || '');
  const email = session.user?.email || '';
  const canReadCompany = session.hasPermission('settings.read');
  const canReadBilling = session.hasPermission('billing.read');
  const canManageCompany = session.hasPermission('settings.write');
  const company = useQuery({
    queryKey: ['management-company', tenantId, email],
    queryFn: async () => {
      const result = await getCompanySettings();
      if (String(result.tenant_id || '') !== tenantId) {
        throw new Error('De bedrijfsomgeving is gewijzigd. Open het beheer opnieuw.');
      }
      return result;
    },
    enabled: Boolean(tenantId) && canReadCompany,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const billing = useQuery({
    queryKey: ['management-billing', tenantId, email],
    queryFn: async () => {
      const result = await getTenantBillingStatus();
      if (result.tenant_id !== tenantId) {
        throw new Error('De abonnementsgegevens horen bij een andere bedrijfsomgeving. Open het beheer opnieuw.');
      }
      return result;
    },
    enabled: Boolean(tenantId) && canReadBilling,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const value = (key: string) => {
    const raw = company.data?.[key];
    return typeof raw === 'string' && raw.trim() ? raw : 'Nog niet ingevuld';
  };
  const current = billing.isError ? undefined : billing.data;
  const name = !company.isError && typeof company.data?.company_name === 'string'
    ? company.data.company_name
    : session.user?.tenant || 'Je organisatie';
  const accessLabel = current?.access_mode
    ? ({ full_access: 'Volledige toegang', read_only: 'Alleen lezen', blocked: 'Geblokkeerd' } as Record<string, string>)[current.access_mode] || current.access_mode
    : 'Niet beschikbaar';

  return (
    <div className="wi-page" data-page="company-management-overview">
      <ManagementHeading title="Overzicht" description={`Bedrijfsbeheer voor ${name}. Je gegevens, gebruikers en abonnement op één plek.`} />
      <div className="wi-actions">
        <Link className="btn btn-primary" to="/projecten">Naar projecten</Link>
        {canReadBilling && <Link className="btn btn-secondary" to="/billing">Abonnement bekijken</Link>}
      </div>

      {canReadBilling && (
        <State loading={billing.isPending} error={billing.error} onRetry={() => void billing.refetch()}>
          {current && (
            <div className="customer-form-grid management-overview-stats">
              <Metric label="Bedrijfsstatus" value={<CustomerBadge status={current.tenant_status} />} note={accessLabel} />
              <Metric label="Abonnement" value={current.subscription.plan_name || current.subscription.plan_code || 'Nog niet vastgelegd'} note={<CustomerBadge status={current.subscription.status} />} />
              <Metric label="Gebruikers" value={current.users_count} note={current.subscription.seats == null ? 'Aantal gebruikersplaatsen niet beschikbaar' : `${current.subscription.seats} gebruikersplaatsen in het abonnement`} />
              <Metric label="Jouw rol" value={companyRoleLabel(session.user?.role)} note={email} />
            </div>
          )}
        </State>
      )}

      <div className="customer-form-grid">
        <section className="wi-panel customer-panel-body">
          <div className="customer-panel-heading"><h2>Bedrijfsgegevens</h2></div>
          {canReadCompany ? (
            <State loading={company.isPending} error={company.error} onRetry={() => void company.refetch()}>
              {company.data && (
                <>
                  <dl className="customer-summary">
                    <div><dt>Bedrijf</dt><dd>{value('company_name')}</dd></div>
                    <div><dt>Contactpersoon</dt><dd>{value('contact_person')}</dd></div>
                    <div><dt>E-mailadres</dt><dd>{value('email')}</dd></div>
                    <div><dt>Adres</dt><dd>{value('address_line_1')}<br />{[company.data.postal_code, company.data.city].filter((part) => typeof part === 'string' && part.trim()).join(' ')}</dd></div>
                  </dl>
                  <Link className="customer-link" to="/beheer?tab=bedrijfsgegevens">{canManageCompany ? 'Bedrijfsgegevens aanpassen' : 'Bedrijfsgegevens bekijken'}</Link>
                </>
              )}
            </State>
          ) : (
            <>
              <dl className="customer-summary">
                <div><dt>Bedrijf</dt><dd>{name}</dd></div>
                <div><dt>Jouw rol</dt><dd>{companyRoleLabel(session.user?.role)}</dd></div>
                <div><dt>Jouw account</dt><dd>{email}</dd></div>
              </dl>
              <p className="customer-subtle">De bedrijfsbeheerder beheert de organisatiegegevens en het abonnement.</p>
            </>
          )}
        </section>
        <section className="wi-panel customer-panel-body">
          <div className="customer-panel-heading"><h2>Snel naar</h2></div>
          <div className="management-quick-links">
            {canManageCompany && <Link className="management-quick-link" to="/beheer?tab=gebruikers"><strong>Gebruikers</strong><span>Bekijk de accounts, rollen en status binnen je bedrijf.</span></Link>}
            {canReadBilling && <Link className="management-quick-link" to="/billing"><strong>Abonnement en facturen</strong><span>Bekijk je pakket, betaalafspraken en facturen.</span></Link>}
            {canReadCompany && <Link className="management-quick-link" to="/beheer?tab=bedrijfsgegevens"><strong>Bedrijfsgegevens</strong><span>Contactgegevens, factuuradres en het logo op je rapporten.</span></Link>}
            <Link className="management-quick-link" to="/beheer?tab=support"><strong>Support</strong><span>Hulp bij projecten, inspecties en toegang.</span></Link>
          </div>
        </section>
      </div>

      {current && (
        <section className="wi-panel customer-panel-body">
          <div className="customer-panel-heading"><h2>Abonnementsperiode</h2><Link className="customer-link" to="/billing">Details bekijken</Link></div>
          <dl className="customer-summary">
            <div><dt>Facturatie</dt><dd>{current.subscription.billing_cycle === 'monthly' ? 'Maandelijks' : current.subscription.billing_cycle === 'yearly' ? 'Jaarlijks' : 'Niet vastgelegd'}</dd></div>
            <div><dt>Huidige periode tot</dt><dd>{date(current.subscription.current_period_end)}</dd></div>
            {current.subscription.trial_ends_at && <div><dt>Proefperiode tot</dt><dd>{date(current.subscription.trial_ends_at)}</dd></div>}
          </dl>
        </section>
      )}
    </div>
  );
}

function CompanyUsers() {
  const session = useSession();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const tenantId = String(session.user?.tenantId || '');
  const members = useQuery({
    queryKey: ['management-team', tenantId, session.user?.email],
    queryFn: getCompanyMembers,
    enabled: Boolean(tenantId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const rows = members.data || [];
  const searchTerm = search.trim().toLocaleLowerCase('nl-NL');
  const filtered = rows.filter((member) =>
    (!searchTerm || `${member.name || ''} ${member.email}`.toLocaleLowerCase('nl-NL').includes(searchTerm)) &&
    (!role || member.role === role) &&
    (!status || member.status === status),
  );

  return (
    <div className="wi-page" data-page="company-management-users">
      <ManagementHeading title="Gebruikers" description={`Accounts en rollen van ${session.user?.tenant || 'je organisatie'}.`} />
      <State loading={members.isPending} error={members.error} onRetry={() => void members.refetch()}>
        {members.data && (
          <section className="wi-panel customer-panel-body">
            <div className="customer-panel-heading">
              <div><h2>Gebruikers van je bedrijf</h2><p className="customer-subtle">{rows.length} accounts · {rows.filter((member) => member.status === 'active').length} actief</p></div>
              <Button variant="secondary" disabled={members.isFetching} onClick={() => void members.refetch()}>{members.isFetching ? 'Vernieuwen…' : 'Vernieuwen'}</Button>
            </div>
            <div className="customer-toolbar">
              <label className="wi-field">Zoek naam of e-mailadres<Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <label className="wi-field">Rol<select value={role} onChange={(event) => setRole(event.target.value)}><option value="">Alle rollen</option>{[...new Set(rows.map((member) => member.role))].sort().map((value) => <option key={value} value={value}>{companyRoleLabel(value)}</option>)}</select></label>
              <label className="wi-field">Status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Alle statussen</option>{[...new Set(rows.map((member) => member.status))].sort().map((value) => <option key={value} value={value}>{companyMemberStatusLabel(value)}</option>)}</select></label>
            </div>
            <p className="customer-subtle" role="status">{filtered.length} van {rows.length} accounts zichtbaar</p>
            <div className="customer-table-wrap">
              <table className="wi-table">
                <thead><tr><th>Medewerker</th><th>Rol</th><th>Status</th><th>Toegevoegd</th></tr></thead>
                <tbody>
                  {filtered.map((member) => (
                    <tr key={member.tenant_user_id}>
                      <td><div className="customer-name"><strong>{member.name || member.email}{member.email.toLowerCase() === session.user?.email.toLowerCase() ? ' (jij)' : ''}</strong><small>{member.email}</small></div></td>
                      <td>{companyRoleLabel(member.role)}</td>
                      <td><Badge tone={member.status === 'active' ? 'success' : 'neutral'}>{companyMemberStatusLabel(member.status)}</Badge></td>
                      <td>{date(member.created_at)}</td>
                    </tr>
                  ))}
                  {!filtered.length && <tr><td colSpan={4} className="customer-list-empty">{rows.length ? 'Geen gebruikers gevonden. Pas je zoekopdracht of filters aan.' : 'Er zijn geen gebruikers door de server teruggegeven.'}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </State>
      <section className="wi-panel customer-panel-body">
        <h2>Toegang wijzigen</h2>
        <p>Neem voor een nieuw account of een wijziging in de toegang contact op met de platformbeheerder.</p>
        <Link className="customer-link" to="/beheer?tab=support">Ondersteuning bij gebruikers en toegang</Link>
      </section>
    </div>
  );
}

export default function CompanyManagementPage() {
  const [parameters] = useSearchParams();
  const session = useSession();
  const supporting = useSupportSessionStore((state) => Boolean(state.session));
  const tab = parameters.get('tab') || 'overzicht';
  if (tab === 'support') return <HelpPage />;
  if (supporting) {
    return (
      <div className="wi-page" data-page="company-management-support-scope">
        <ManagementHeading title="Meekijken in de werkomgeving" description="De tijdelijke supportsessie geeft alleen leestoegang tot het werkoverzicht, projecten en inspecties." />
        <section className="wi-panel customer-panel-body">
          <h2>Bedrijfsbeheer buiten de supportsessie</h2>
          <p>Beëindig de supportsessie via de balk hierboven om terug te keren naar het klantdossier.</p>
          <Link className="btn btn-primary" to="/dashboard">Naar werkomgeving</Link>
        </section>
      </div>
    );
  }
  if (!session.user?.tenantId) {
    return (
      <div className="wi-page" data-page="company-management-missing-context">
        <ManagementHeading title="Bedrijfsbeheer" description="Gegevens en toegang van je bedrijfsomgeving." />
        <ErrorState title="Bedrijfsomgeving niet beschikbaar" description="Je account heeft momenteel geen bevestigde bedrijfsomgeving. Meld je opnieuw aan om je toegang te controleren." />
        <Link className="btn btn-primary" to="/logout">Opnieuw aanmelden</Link>
      </div>
    );
  }
  if (tab === 'bedrijfsgegevens' || tab === 'instellingen') {
    if (!session.hasPermission('settings.read')) return <PermissionMessage />;
    return (
      <div className="wi-page" data-page="company-management-settings">
        <ManagementHeading title="Bedrijfsgegevens" description="Houd de contact- en factuurgegevens en het logo van je bedrijf actueel." />
        <CompanySettingsCard key={String(session.user?.tenantId || '')} />
      </div>
    );
  }
  if (tab === 'gebruikers') {
    if (!session.hasPermission('settings.write')) return <PermissionMessage />;
    return <CompanyUsers key={String(session.user?.tenantId || '')} />;
  }
  return <CompanyOverview />;
}
