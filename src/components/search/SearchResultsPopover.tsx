import { t, useLanguage } from '@/i18n';
import { searchTarget, searchLabel } from './searchTargets';
import {
  FileText,
  FolderKanban,
  Search,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { listCustomers } from '@/api/superadminCustomers';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useLocation, useNavigate } from 'react-router-dom';
import { appRouteMeta } from '@/app/router/routes';
import { useSession } from '@/app/session/SessionContext';
import { useUiStore } from '@/app/store/ui-store';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';

function readSubtitle(group: string, row: Record<string, unknown>) {
  const status = row.status || row.project_name || row.type || row.result || '';
  return `${group}${status ? ` · ${String(status)}` : ''}`;
}

export function SearchResultsPopover() {
  useLanguage();
  const navigate = useNavigate();
  const session = useSession();
  const { globalSearch, setGlobalSearch } = useUiStore();
  const platform =
    useLocation().pathname.startsWith('/superadmin') &&
    session.hasPermission('tenants.read');
  const debounced = useDebouncedValue(globalSearch.trim(), 250);
  const apiSearch = useGlobalSearch(platform ? '' : globalSearch);
  const customerSearch = useQuery({
    queryKey: ['customer-search', debounced],
    queryFn: () => listCustomers({ q: debounced }),
    enabled:
      platform &&
      session.hasPermission('tenants.read') &&
      debounced.length >= 2,
  });
  const activeSearch = platform ? customerSearch : apiSearch;

  const query = globalSearch.trim();
  const routeResults = (() => {
    if (query.length < 2) return [];
    const needle = query.toLowerCase();
    return appRouteMeta
      .filter((item) => !item.roles || session.hasRole(item.roles))
      .filter((item) =>
        [item.label, item.description, ...(item.keywords || [])]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
      .slice(0, 5)
      .map((item) => ({
        disabled: false,
        key: item.path,
        title: item.label,
        subtitle: item.description,
        icon: item.icon,
        onSelect: () => {
          navigate(item.path);
          setGlobalSearch('');
        },
      }));
  })();

  const apiResults = (() => {
    if (platform)
      return (customerSearch.data?.items || []).slice(0, 6).map((customer) => ({
        disabled: false,
        key: customer.id,
        title: customer.name,
        subtitle:
          t('Klant') + ' · ' + (customer.contact_person || customer.email || ''),
        icon: Building2,
        onSelect: () => {
          navigate(`/superadmin/tenant/${customer.id}/profile`);
          setGlobalSearch('');
        },
      }));
    const payload = apiSearch.data;
    if (!payload || query.length < 2) return [];

    const buckets = [
      {
        group: t('Projecten'),
        type: 'projects' as const,
        rows: payload.projects || [],
        icon: FolderKanban,
      },
      {
        group: t('Onderdelen'),
        type: 'assemblies' as const,
        rows: payload.assemblies || [],
        icon: FolderKanban,
      },
      {
        group: t('Lassen'),
        type: 'welds' as const,
        rows: payload.welds || [],
        icon: ShieldCheck,
      },
      {
        group: t('Documenten'),
        type: 'documents' as const,
        rows: payload.documents || [],
        icon: FileText,
      },
      {
        group: t('Inspecties'),
        type: 'inspections' as const,
        rows: payload.inspections || [],
        icon: Search,
      },
    ];

    return buckets.flatMap((bucket) =>
      bucket.rows.slice(0, 2).map((row) => {
        const record = row as Record<string, unknown>;
        const target = searchTarget(bucket.type, record);
        return {
          disabled: !target,
          key: `${bucket.group}-${String(record.id || searchLabel(record))}`,
          title: searchLabel(record),
          subtitle:
            readSubtitle(bucket.group, record) +
            (!target ? ' · ' + t('Projectcontext ontbreekt') : ''),
          icon: bucket.icon,
          onSelect: () => {
            if (target) navigate(target);
            setGlobalSearch('');
          },
        };
      }),
    );
  })();

  const results = [...routeResults, ...apiResults].slice(0, 8);

  if (query.length < 2) return null;

  return (
    <div
      className="search-popover"
      aria-label={t("Zoekresultaten")}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setGlobalSearch('');
      }}
    >
      {activeSearch.isFetching ? (
        <div className="search-popover-empty">{t("Zoekresultaten laden…")}</div>
      ) : null}
      {activeSearch.isError ? (
        <div className="search-popover-empty" role="alert">{t("Zoeken is tijdelijk niet beschikbaar.")}{' '}
          <button onClick={() => void activeSearch.refetch()}>{t("Opnieuw proberen")}</button>
        </div>
      ) : null}
      {!activeSearch.isError &&
      !activeSearch.isFetching &&
      results.length === 0 ? (
        <div className="search-popover-empty">{t("Geen resultaten gevonden.")}</div>
      ) : null}
      {results.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.key}
            type="button"
            className="search-popover-item"
            disabled={item.disabled}
            onClick={item.onSelect}
          >
            <span className="search-popover-icon">
              {Icon ? <Icon size={16} /> : <Search size={16} />}
            </span>
            <span className="search-popover-copy">
              <strong>{item.title}</strong>
              <small>{item.subtitle}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
