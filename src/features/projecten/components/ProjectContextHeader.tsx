import { t, useLanguage } from '@/i18n';
import { Card } from '@/components/ui/Card';
import { useProject } from '@/hooks/useProjects';

function textOf(value: unknown, fallback = '—') {
  if (value == null) return fallback;
  const text = String(value).trim();
  return text.length ? text : fallback;
}

export function ProjectContextHeader({
  projectId,
  title,
}: {
  projectId: string;
  title?: string;
}) {
  useLanguage();
  const projectQuery = useProject(projectId);
  const project = projectQuery.data;

  if (!projectId) return null;
  if (projectQuery.isLoading || !project) return null;

  return (
    <Card data-testid="project-context-header">
      <div style={{ display: 'grid', gap: 12 }}>
        {title ? <div className="eyebrow">{title}</div> : null}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(160px, 1fr))',
            gap: 12,
            alignItems: 'stretch',
          }}
        >
          <div>
            <div className="list-subtle">{t("Projectnaam")}</div>
            <strong>{textOf(project.name || project.omschrijving, t("Project"))}</strong>
          </div>
          <div>
            <div className="list-subtle">{t("Projectnummer")}</div>
            <strong>{textOf(project.projectnummer || project.code)}</strong>
          </div>
          <div>
            <div className="list-subtle">{t("Opdrachtgever")}</div>
            <strong>{textOf(project.client_name || project.opdrachtgever, t("Geen opdrachtgever"))}</strong>
          </div>
          <div>
            <div className="list-subtle">{t("Executieklasse")}</div>
            <strong>{textOf(project.execution_class || project.executieklasse, t("Executieklasse onbekend"))}</strong>
          </div>
        </div>
      </div>
    </Card>
  );
}
