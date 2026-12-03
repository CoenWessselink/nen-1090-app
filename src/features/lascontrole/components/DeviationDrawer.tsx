import { t, useLanguage } from '@/i18n';
import React from 'react';
import { Drawer } from '@/components/overlays/Drawer';
import type { Weld } from '@/types/domain';

type DrawerProps = {
  open: boolean;
  inspection: Weld | null;
  onClose: () => void;
};

export function DeviationDrawer({ open, inspection, onClose }: DrawerProps) {
  useLanguage();
  return (
    <Drawer open={open} onClose={onClose} title={t("Lasdetail & opvolging")}>
      {inspection ? <div>{String(inspection.weld_number || inspection.id)}</div> : null}
    </Drawer>
  );
}
