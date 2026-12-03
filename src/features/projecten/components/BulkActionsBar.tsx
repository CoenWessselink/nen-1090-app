import { t, useLanguage } from '@/i18n';
import { useMemo, useState } from 'react';
import { BadgeCheck, Boxes, HardHat, ShieldCheck, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { InlineMessage } from '@/components/feedback/InlineMessage';
import { ConfirmActionDialog } from '@/components/dialogs/ConfirmActionDialog';
import { useProjectBulkMutation } from '@/hooks/useProjects';

const actionMeta = {
  approve: {
    get label() { return t("Alles accorderen"); },
    icon: BadgeCheck,
    get description() { return t("Zet inspectiechecks op akkoord, accordeert onderliggende lassen en zet projectstatus waar nodig naar gereed."); },
  },
  template: {
    get label() { return t("Inspectietemplate toepassen"); },
    icon: ShieldCheck,
    get description() { return t("Standaard inspectietemplate op de geselecteerde projecten toepassen."); },
  },
  materials: {
    get label() { return t("Materialen toevoegen"); },
    icon: Boxes,
    get description() { return t("Projectmaterialen vanuit settings toevoegen aan de geselecteerde projecten."); },
  },
  wps: {
    get label() { return t("WPS toevoegen"); },
    icon: Wrench,
    get description() { return t("Beschikbare WPS records bulk koppelen aan de geselecteerde projecten."); },
  },
  welders: {
    get label() { return t("Lassers toevoegen"); },
    icon: HardHat,
    get description() { return t("Beschikbare lassers bulk koppelen aan de geselecteerde projecten."); },
  },
} as const;

type BulkAction = keyof typeof actionMeta;

type BulkMutationResult = {
  count: number;
  action: BulkAction;
  approvedWelds: number;
  projectsMarkedReady: number;
};

type BulkActionsBarProps = {
  projectIds: Array<string | number>;
  onDone?: (message: string) => void;
};

export function BulkActionsBar({ projectIds, onDone }: BulkActionsBarProps) {
  useLanguage();
  const [pendingAction, setPendingAction] = useState<BulkAction | null>(null);
  const bulkMutation = useProjectBulkMutation();
  const count = projectIds.length;
  const activeMeta = pendingAction ? actionMeta[pendingAction] : null;

  const uniqueProjectIds = useMemo(
    () => [...new Set(projectIds.map((value) => String(value)).filter(Boolean))],
    [projectIds],
  );

  if (!count) return null;

  return (
    <Card>
      <div className="section-title-row">
        <h3>{t("Bulkacties")}</h3>
        <InlineMessage tone="neutral">{t("{value0} project(en) geselecteerd", { value0: count })}</InlineMessage>
      </div>

      <div className="toolbar-cluster">
        {(Object.keys(actionMeta) as BulkAction[]).map((key) => {
          const Icon = actionMeta[key].icon;
          return (
            <Button
              key={key}
              variant="secondary"
              onClick={() => setPendingAction(key)}
              disabled={bulkMutation.isPending}
            >
              <Icon size={16} /> {actionMeta[key].label}
            </Button>
          );
        })}
      </div>

      <ConfirmActionDialog
        open={Boolean(pendingAction && activeMeta)}
        title={activeMeta?.label || t("Bulkactie")}
        description={
          activeMeta
            ? t("{value0} Dit wordt uitgevoerd voor {value1} geselecteerde project(en).", { value0: activeMeta.description, value1: count })
            : ''
        }
        confirmLabel={activeMeta?.label || t("Uitvoeren")}
        onClose={() => setPendingAction(null)}
        onConfirm={async () => {
          if (!pendingAction) return;

          const result = (await bulkMutation.mutateAsync({
            action: pendingAction,
            projectIds: uniqueProjectIds,
          })) as BulkMutationResult;

          const detail =
            pendingAction === 'approve'
              ? t(" {value0} lassen akkoord, {value1} project(en) op gereed.", { value0: result.approvedWelds, value1: result.projectsMarkedReady })
              : '';

          const message = t("{value0} uitgevoerd voor {value1} project(en).{value2}", { value0: actionMeta[pendingAction].label, value1: result.count, value2: detail });

          onDone?.(message);
          setPendingAction(null);
        }}
      />
    </Card>
  );
}
