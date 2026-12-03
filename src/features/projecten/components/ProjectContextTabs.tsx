import { t, useLanguage } from '@/i18n';
import type { ReactNode } from 'react';
import { FolderKanban } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { Tabs } from '@/components/ui/Tabs';

export const projectContextTabs = [
  { value: 'overzicht', get label() { return t("Overzicht"); } },
  { value: 'ce-dossier', get label() { return t("CE-Dossier"); } },
  { value: 'assemblies', get label() { return t("Assemblies"); } },
  { value: 'lassen', get label() { return t("Lassen"); } },
  { value: 'documenten', get label() { return t("Documenten"); } },
  { value: 'historie', get label() { return t("Historie"); } },
];

export function resolveProjectContextTab(pathname: string) {
  if (pathname.endsWith('/assemblies') || pathname.includes('/assemblies/')) return 'assemblies';
  if (pathname.endsWith('/lassen') || pathname.includes('/lassen/')) return 'lassen';
  if (pathname.endsWith('/documenten')) return 'documenten';
  if (pathname.endsWith('/ce-v2') || pathname.includes('/ce-v2')) return 'ce-dossier';
  if (pathname.endsWith('/ce-dossier')) return 'ce-dossier';
  if (pathname.endsWith('/historie')) return 'historie';
  if (pathname.endsWith('/overzicht')) return 'overzicht';
  return 'overzicht';
}

export function ProjectContextTabs({
  projectId,
  value,
  searchSlot,
}: {
  projectId: string;
  value: string;
  searchSlot?: ReactNode;
}) {
  useLanguage();
  const navigate = useNavigate();

  return (
    <Card className="project-context-tabs-card" data-project-structure="tabs" data-testid="project-context-tabs">
      <div className="project-context-tabs-header">
        <div className="project-context-tabs-copy">
          <div className="project-context-tabs-kicker">
            <FolderKanban size={14} />
            <span>{t("Projectnavigatie")}</span>
          </div>
          <strong>{t("Elke projectpagina gebruikt dezelfde vaste tabvolgorde")}</strong>
          <div className="list-subtle">{t("Tabs bovenin, daarna projectkop, acties, filters, KPI’s en de werktafel.")}</div>
        </div>
        {searchSlot ? <div className="project-context-tabs-search">{searchSlot}</div> : null}
      </div>
      <Tabs
        tabs={projectContextTabs}
        value={value}
        onChange={(next) => {
          const segment = next === 'ce-dossier' ? 'ce-v2' : next;
          navigate(`/projecten/${projectId}/${segment}`);
        }}
      />
    </Card>
  );
}
