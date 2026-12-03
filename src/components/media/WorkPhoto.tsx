import { t } from '@/i18n';
import './work-media.css';

export type WorkPhotoKind = 'workshop' | 'inspection' | 'project';
const descriptions: Record<WorkPhotoKind, string> = {
  get workshop() { return t("Lasser aan het werk in een metaalwerkplaats"); },
  get inspection() { return t("Medewerker meet een metalen frame"); },
  get project() { return t("Metaalbewerking met zichtbaar laslicht"); },
};

export function WorkPhoto({ kind, className = '', priority = false }: { kind: WorkPhotoKind; className?: string; priority?: boolean }) {
  const width = kind === 'project' ? 1500 : 1600;
  const height = kind === 'project' ? 1200 : kind === 'inspection' ? 1068 : 1067;
  return (
    <img
      className={`wi-work-photo ${className}`}
      src={`/media/wip/welding-${kind}-800.webp`}
      srcSet={`/media/wip/welding-${kind}-800.webp 800w, /media/wip/welding-${kind}.webp ${width}w`}
      sizes="(max-width: 700px) 100vw, 44vw"
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      alt={descriptions[kind]}
    />
  );
}
