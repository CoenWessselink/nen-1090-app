import { t, useLanguage } from '@/i18n';
export function UploadProgress({ progress }: { progress: number }) {
  useLanguage();
  return (
    <div className="upload-progress">
      <div className="upload-progress-bar" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
      <span>{t("{value0}%", { value0: progress })}</span>
    </div>
  );
}
