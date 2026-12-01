import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpenCheck,
  FileStack,
  Layers3,
  RefreshCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  getNormProfiles,
  getNormStandards,
  getNormSystems,
  getNormTemplates,
  type InspectionTemplate,
  type NormProfile,
  type NormStandard,
  type NormSystem,
} from '@/api/norms';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { SettingsNav } from '@/features/instellingen/components/SettingsNav';
import { MobilePageScaffold } from '@/features/mobile/MobilePageScaffold';

const tabs = [
  {
    key: 'systems',
    label: 'Normsystemen',
    icon: Layers3,
    tone: 'primary' as const,
  },
  {
    key: 'standards',
    label: 'Normenbibliotheek',
    icon: BookOpenCheck,
    tone: 'success' as const,
  },
  {
    key: 'profiles',
    label: 'Normprofielen',
    icon: ShieldCheck,
    tone: 'warning' as const,
  },
  {
    key: 'templates',
    label: 'Inspectietemplates',
    icon: FileStack,
    tone: 'secondary' as const,
  },
] as const;

type TabKey = (typeof tabs)[number]['key'];

const EMPTY_SYSTEMS: NormSystem[] = [];
const EMPTY_STANDARDS: NormStandard[] = [];
const EMPTY_PROFILES: NormProfile[] = [];
const EMPTY_TEMPLATES: InspectionTemplate[] = [];

function normalized(value: unknown) {
  return String(value || '').toLowerCase();
}
function matchesQuery(row: Record<string, unknown>, query: string) {
  return (
    !query ||
    Object.values(row).some((value) =>
      normalized(value).includes(query.toLowerCase()),
    )
  );
}
function activeBadge(active?: boolean) {
  return (
    <Badge tone={active === true ? 'success' : 'neutral'}>
      {active === true ? 'Actief' : active === false ? 'Inactief' : 'Onbekend'}
    </Badge>
  );
}

export function NormsSettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab: TabKey = tabs.some((item) => item.key === params.get('tab'))
    ? (params.get('tab') as TabKey)
    : 'profiles';
  const query = params.get('q') || '';
  const setTab = (next: TabKey) =>
    setParams((current) => {
      current.set('tab', next);
      current.delete('q');
      return current;
    });
  const setQuery = (next: string) =>
    setParams(
      (current) => {
        if (next) current.set('q', next);
        else current.delete('q');
        return current;
      },
      { replace: true },
    );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    null,
  );
  const normQuery = useQuery({
    queryKey: ['norm-catalog', tab],
    queryFn: async () => {
      if (tab === 'systems') return { systems: await getNormSystems() };
      if (tab === 'standards')
        return { standards: await getNormStandards({ active: true }) };
      if (tab === 'profiles')
        return { profiles: await getNormProfiles({ active: true }) };
      return { templates: await getNormTemplates({ active: true }) };
    },
  });
  const systems: NormSystem[] = normQuery.data?.systems || EMPTY_SYSTEMS;
  const standards: NormStandard[] =
    normQuery.data?.standards || EMPTY_STANDARDS;
  const profiles: NormProfile[] = normQuery.data?.profiles || EMPTY_PROFILES;
  const templates: InspectionTemplate[] =
    normQuery.data?.templates || EMPTY_TEMPLATES;
  const selectedTemplate =
    templates.find((item) => String(item.id) === selectedTemplateId) || null;
  const loading = normQuery.isLoading;
  const error =
    normQuery.error instanceof Error
      ? normQuery.error.message
      : normQuery.isError
        ? 'Gegevens zijn tijdelijk niet beschikbaar.'
        : null;
  const visibleSystems = useMemo(
    () =>
      systems.filter((row) =>
        matchesQuery(row as Record<string, unknown>, query),
      ),
    [systems, query],
  );
  const visibleStandards = useMemo(
    () =>
      standards.filter((row) =>
        matchesQuery(row as Record<string, unknown>, query),
      ),
    [standards, query],
  );
  const visibleProfiles = useMemo(
    () =>
      profiles.filter((row) =>
        matchesQuery(row as Record<string, unknown>, query),
      ),
    [profiles, query],
  );
  const visibleTemplates = useMemo(
    () =>
      templates.filter((row) =>
        matchesQuery(row as Record<string, unknown>, query),
      ),
    [templates, query],
  );

  return (
    <MobilePageScaffold
      title="Normeringen"
      subtitle="Kies het juiste normprofiel. Bekijk de bron en de bijbehorende inspectiepunten."
      backTo="/settings-v2"
      rightSlot={
        <button
          type="button"
          className="mobile-icon-button"
          onClick={() => void normQuery.refetch()}
          disabled={normQuery.isFetching}
          aria-label="Verversen"
        >
          <RefreshCcw size={18} />
        </button>
      }
    >
      <div className="norms-settings-page settings-page">
        <SettingsNav active="normeringen" />

        <nav
          className="wi-tabs wi-secondary-tabs"
          aria-label="Normenbibliotheek"
        >
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={tab === item.key}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <Card>
          <div className="section-title-row">
            <h3>
              <Search size={18} /> Zoeken en filteren
            </h3>
          </div>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Zoek in normeringen"
            placeholder="Zoek op code, naam, norm of profiel…"
          />
        </Card>

        {loading ? <LoadingState label="Normeringen laden…" /> : null}
        {error ? (
          <ErrorState
            title="Normeringen niet geladen"
            description={error}
            onRetry={() => void normQuery.refetch()}
          />
        ) : null}

        {!loading && !error && tab === 'systems' ? (
          <Card>
            <div className="responsive-table-wrap">
              <table className="enterprise-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Naam</th>
                    <th>Regio</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSystems.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.code}</strong>
                      </td>
                      <td>{row.name}</td>
                      <td>{row.region || '—'}</td>
                      <td>{activeBadge(row.is_active)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!visibleSystems.length ? (
              <EmptyState
                title="Geen normsystemen"
                description="Er zijn nog geen normsystemen beschikbaar."
              />
            ) : null}
          </Card>
        ) : null}
        {!loading && !error && tab === 'standards' ? (
          <Card>
            <div className="responsive-table-wrap">
              <table className="enterprise-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Titel</th>
                    <th>Versie</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStandards.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.code}</strong>
                      </td>
                      <td>{row.title}</td>
                      <td>{row.version || '—'}</td>
                      <td>{activeBadge(row.is_active)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!visibleStandards.length ? (
              <EmptyState
                title="Geen normen"
                description="De normenbibliotheek is nog leeg."
              />
            ) : null}
          </Card>
        ) : null}
        {!loading && !error && tab === 'profiles' ? (
          <Card>
            <div className="responsive-table-wrap">
              <table className="enterprise-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Naam</th>
                    <th>Regio</th>
                    <th>EXC</th>
                    <th>ISO 3834</th>
                    <th>ISO 5817</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleProfiles.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.code}</strong>
                      </td>
                      <td>{row.name}</td>
                      <td>{row.region || '—'}</td>
                      <td>{row.exc_class || '—'}</td>
                      <td>{row.iso3834_level || '—'}</td>
                      <td>{row.iso5817_level || '—'}</td>
                      <td>{activeBadge(row.is_active)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!visibleProfiles.length ? (
              <EmptyState
                title="Geen normprofielen"
                description="Er zijn nog geen normprofielen beschikbaar voor deze selectie. Neem contact op met je beheerder als je een profiel mist."
              />
            ) : null}
          </Card>
        ) : null}
        {!loading && !error && tab === 'templates' ? (
          <div className="content-grid-2">
            <Card>
              <div className="responsive-table-wrap">
                <table className="enterprise-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Naam</th>
                      <th>Type</th>
                      <th>Versie</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTemplates.map((row) => (
                      <tr
                        key={row.id}
                        className={
                          selectedTemplate?.id === row.id
                            ? 'is-selected-row'
                            : ''
                        }
                      >
                        <td>
                          <button
                            className="wi-link-button"
                            onClick={() =>
                              setSelectedTemplateId(String(row.id))
                            }
                          >
                            {row.code}
                          </button>
                        </td>
                        <td>{row.name}</td>
                        <td>{row.template_type || '—'}</td>
                        <td>{row.version ? `v${row.version}` : 'Onbekend'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <div className="section-title-row">
                <h3>Inspectiepunten</h3>
                {selectedTemplate ? (
                  <Badge tone="neutral">{selectedTemplate.code}</Badge>
                ) : null}
              </div>
              {selectedTemplate ? (
                <div className="norm-template-preview">
                  {(selectedTemplate.sections || []).map((section) => (
                    <section key={section.code}>
                      <h4>{section.name}</h4>
                      {(section.items || []).map((item) => (
                        <div key={item.code} className="norm-template-item">
                          <strong>{item.label}</strong>
                          <span>
                            {item.norm_code || ''} {item.norm_reference || ''}
                          </span>
                          {item.required ? (
                            <Badge tone="warning">Verplicht</Badge>
                          ) : null}
                        </div>
                      ))}
                    </section>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Selecteer een template"
                  description="Kies een template om secties en inspectiepunten te bekijken."
                />
              )}
            </Card>
          </div>
        ) : null}
      </div>
    </MobilePageScaffold>
  );
}
