import { t, useLanguage } from '@/i18n';
import { Download, FileArchive, FileSpreadsheet, FileText } from 'lucide-react';
import { Drawer } from '@/components/overlays/Drawer';
import { Button } from '@/components/ui/Button';

type ExportKind = 'ce' | 'zip' | 'pdf' | 'excel';

export function ExportCenterDrawer({
  open,
  onClose,
  onExport,
  pending,
}: {
  open: boolean;
  onClose: () => void;
  onExport: (kind: ExportKind) => void;
  pending?: Partial<Record<ExportKind, boolean>>;
}) {
  useLanguage();
  return (
    <Drawer open={open} onClose={onClose} title={t("Exportcentrum")}>
      <div className="detail-stack">
        <div className="content-panel">
          <h4>{t("Beschikbare exports")}</h4>
          <p>{t("Gebruikt de canonieke compliance-exportflow voor viewer, download en bijlagen. PDF en download lopen via dezelfde backendroute zodat auth en bestandsnamen consistent blijven.")}</p>
        </div>
        <div className="stack-actions">
          <Button variant="secondary" onClick={() => onExport('excel')} disabled={pending?.excel}><FileSpreadsheet size={16} />{t(" Excel export")}</Button>
          <Button variant="secondary" onClick={() => onExport('pdf')} disabled={pending?.pdf}><FileText size={16} />{t(" PDF export")}</Button>
          <Button variant="secondary" onClick={() => onExport('zip')} disabled={pending?.zip}><FileArchive size={16} />{t(" ZIP export")}</Button>
          <Button onClick={() => onExport('ce')} disabled={pending?.ce}><Download size={16} />{t(" CE rapport")}</Button>
        </div>
      </div>
    </Drawer>
  );
}
