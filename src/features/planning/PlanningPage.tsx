import { t, useLanguage } from '@/i18n';
import { useMemo, useState } from 'react';
import { CalendarRange, Download, RefreshCcw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { DataTable, type ColumnDef } from '@/components/datatable/DataTable';
import { DataTableToolbar } from '@/components/datatable/DataTableToolbar';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorState } from '@/components/feedback/ErrorState';
import { LoadingState } from '@/components/feedback/LoadingState';
import { MobilePageScaffold } from '@/features/mobile/MobilePageScaffold';
import { usePlanning } from '@/hooks/usePlanning';
import type { PlanningItem } from '@/types/domain';
import { downloadCsv } from '@/utils/export';
import { formatDate, toneFromStatus } from '@/utils/format';

export function PlanningPage() {
  useLanguage();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('start_date');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const query = usePlanning({ page, limit: 10, search: search || undefined, status: status !== 'all' ? status : undefined, sort, direction });

  const rows = useMemo(() => query.data?.items || [], [query.data]);

  const columns: ColumnDef<PlanningItem>[] = [
    { key: 'title', header: t("Taak"), sortable: true, cell: (row) => <strong>{row.title || '—'}</strong> },
    { key: 'project_name', header: t("Project"), sortable: true, cell: (row) => row.project_name || '—' },
    { key: 'assignee', header: t("Toegewezen"), sortable: true, cell: (row) => row.assignee || '—' },
    { key: 'start_date', header: t("Start"), sortable: true, cell: (row) => formatDate(row.start_date) },
    { key: 'end_date', header: t("Eind"), sortable: true, cell: (row) => formatDate(row.end_date) },
    { key: 'status', header: t("Status"), sortable: true, cell: (row) => <Badge tone={toneFromStatus(row.status)}>{row.status || '—'}</Badge> },
  ];

  return (
    <MobilePageScaffold
      title={t("Planning")}
      subtitle={t("Server-side zoeken, sorteren en status")}
      backTo="/projecten"
      rightSlot={
        <button type="button" className="mobile-icon-button" onClick={() => query.refetch()} disabled={query.isFetching} aria-label={t("Vernieuwen")}>
          <RefreshCcw size={18} />
        </button>
      }
    >
      <div className="planning-page">
        <Card>
          <DataTableToolbar
            left={<Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t("Zoek op taak, project of medewerker")} />}
            center={
              <Badge tone="neutral">
                <CalendarRange size={14} />{t(" Planning · ")}{query.data?.total || rows.length}{t(" totaal")}</Badge>
            }
            right={
              <div className="toolbar-cluster">
                <Select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">{t("Alle statussen")}</option>
                  <option value="open">{t("Open")}</option>
                  <option value="in-uitvoering">{t("In uitvoering")}</option>
                  <option value="gereed">{t("Gereed")}</option>
                </Select>
                <Button variant="secondary" onClick={() => query.refetch()} disabled={query.isFetching}>
                  <RefreshCcw size={16} />{t(" Vernieuwen")}</Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    downloadCsv(
                      'planning.csv',
                      rows.map((item) => ({
                        taak: item.title,
                        project: item.project_name,
                        toegewezen: item.assignee,
                        start: item.start_date,
                        eind: item.end_date,
                        status: item.status,
                      })),
                    )
                  }
                  disabled={!rows.length}
                >
                  <Download size={16} />{t(" Exporteer CSV")}</Button>
              </div>
            }
          />
          {query.isLoading ? <LoadingState label={t("Planning laden...")} /> : null}
          {query.isError ? (
            <ErrorState
              title={t("Planning niet geladen")}
              description={t("De frontend gebruikt geen fallback-rijen meer. Controleer of het bestaande planning-endpoint beschikbaar is en het verwachte contract teruggeeft.")}
            />
          ) : null}
          {!query.isLoading && !query.isError ? (
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(row) => String(row.id)}
              sortKey={sort}
              sortDirection={direction}
              onSort={(key) => {
                if (sort === key) setDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
                else {
                  setSort(key);
                  setDirection('asc');
                }
                setPage(1);
              }}
              page={page}
              total={query.data?.total || rows.length}
              pageSize={10}
              onPageChange={setPage}
              empty={<EmptyState title={t("Geen planning gevonden")} description={t("Er zijn geen planningstaken teruggekomen vanuit de backend voor deze selectie.")} />}
            />
          ) : null}
        </Card>
      </div>
    </MobilePageScaffold>
  );
}
