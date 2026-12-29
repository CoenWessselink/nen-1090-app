import { useConnection } from './offline/FieldMode';
import { Camera, Paperclip } from 'lucide-react';
import { t, useLanguage } from '@/i18n';
import { Button } from '@/components/ui/Button';
import type { CriterionUpload } from './useCriterionEvidence';

export function CriterionEvidenceCapture({ entries, disabled, busy, onAdd, onRetry, onRemove, displayLabel }: {
  entries: CriterionUpload[];
  disabled: boolean;
  busy: boolean;
  onAdd: (files: File[]) => void;
  onRetry: () => void;
  onRemove: (key: string) => void;
  displayLabel?: (entry: CriterionUpload) => string;
}) {
  useLanguage();
  const online=useConnection();
  return <div className="wi-criterion-capture">
    <div className="wi-criterion-capture-actions">
      <label className="btn btn-secondary wi-capture-label" aria-disabled={disabled || busy}><Camera size={17}/>{t('Foto bij dit controlepunt')}
        <input type="file" accept="image/*" capture="environment" multiple disabled={disabled || busy} onChange={event => { onAdd(Array.from(event.target.files || [])); event.target.value = ''; }}/>
      </label>
      <label className="btn btn-ghost wi-capture-label" aria-disabled={disabled || busy}><Paperclip size={17}/>{t('Bestand toevoegen')}
        <input type="file" accept="image/*,application/pdf,text/*" multiple disabled={disabled || busy} onChange={event => { onAdd(Array.from(event.target.files || [])); event.target.value = ''; }}/>
      </label>
    </div>
    <small className="wi-muted">{!online || entries.some(e=>e.state==='local') ? t('Sla de inspectie op om het bewijs op dit apparaat te bewaren. Upload volgt bij verbinding.') : t('Het bestand wordt direct geüpload en geselecteerd. Sla de inspectie op om de koppeling vast te leggen.')}</small>
    <div className="wi-capture-queue" aria-live="polite">{entries.map(entry => <div key={entry.key} className={entry.state === 'failed' || entry.state === 'unlinked' ? 'wi-upload-failed' : undefined}>
      <span><strong>{entry.file.name}</strong><small>{displayLabel ? displayLabel(entry) : entry.label}</small><small>{entry.state === 'local' ? t('Lokaal geselecteerd') : entry.state === 'done' ? t('Geüpload en geselecteerd') : entry.state === 'uploading' ? t('Uploaden…') : entry.error || t('Wacht op upload')}</small></span>
      {entry.state === 'failed' ? <Button variant="secondary" disabled={disabled || busy} onClick={onRetry}>{t('Upload hervatten')}</Button> : null}
      {entry.state !== 'done' && entry.state !== 'uploading' ? <Button variant="ghost" disabled={disabled || busy} onClick={() => onRemove(entry.key)}>{t('Uploadselectie verwijderen')}</Button> : null}
    </div>)}</div>
  </div>;
}
