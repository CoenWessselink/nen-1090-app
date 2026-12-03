import { t, useLanguage } from '@/i18n';
import type { ReactNode } from 'react';
import { FolderPlus, Hammer, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUiStore } from '@/app/store/ui-store';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export function ProjectWorkspaceActions({
  projectId: _projectId,
  onCreateAssembly,
  onCreateWeld,
  extraActions,
}: {
  projectId: string;
  onCreateAssembly?: () => void;
  onCreateWeld?: () => void;
  extraActions?: ReactNode;
}) {
  useLanguage();
  const navigate = useNavigate();
  const requestCreateProject = useUiStore((state) => state.requestCreateProject);

  return (
    <Card className="project-action-bar">
      <div className="project-action-bar-copy">
        <strong>{t("Actiebalk")}</strong>
        <div className="list-subtle">{t("Snelle projectacties zijn op elk tabblad direct beschikbaar.")}</div>
      </div>

      <div className="project-action-bar-actions">
        <Button
          variant="secondary"
          onClick={() => {
            requestCreateProject();
            navigate('/projecten?intent=create-project');
          }}
        >
          <FolderPlus size={16} />{t(" Nieuw project")}</Button>

        <Button variant="secondary" onClick={() => onCreateAssembly?.()}>
          <Hammer size={16} />{t(" Nieuwe assembly")}</Button>

        <Button onClick={() => onCreateWeld?.()}>
          <Plus size={16} />{t(" Nieuwe las")}</Button>

        {extraActions}
      </div>
    </Card>
  );
}
