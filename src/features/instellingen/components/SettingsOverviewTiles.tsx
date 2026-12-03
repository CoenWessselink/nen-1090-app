import { t, useLanguage } from '@/i18n';
import { BookMarked, DatabaseZap, Layers3, Settings2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

type SettingsOverviewKey = 'masterdata' | 'organisatie' | 'templates' | 'normeringen';

type SettingsOverviewTilesProps = {
  activeKey?: SettingsOverviewKey;
  masterDataCount?: number;
  inspectionTemplateCount?: number;
  companyName?: string;
  onSelect?: (key: SettingsOverviewKey) => void;
};

function displayCompanyName(value?: string) {
  const trimmed = String(value || '').trim();
  return trimmed || t("Organisatie");
}

export function SettingsOverviewTiles({
  activeKey,
  masterDataCount,
  inspectionTemplateCount,
  companyName,
  onSelect,
}: SettingsOverviewTilesProps) {
  useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const currentKey: SettingsOverviewKey =
    activeKey ||
    (location.pathname.includes('/instellingen/templates')
      ? 'templates'
      : location.pathname.includes('/instellingen/normeringen')
        ? 'normeringen'
        : 'masterdata');

  const goTo = (key: SettingsOverviewKey) => {
    if (onSelect && (key === 'masterdata' || key === 'organisatie')) {
      onSelect(key);
      return;
    }
    if (key === 'masterdata') navigate('/settings-v2');
    if (key === 'organisatie') navigate('/settings-v2?tab=organisatie');
    if (key === 'templates') navigate('/instellingen/templates');
    if (key === 'normeringen') navigate('/instellingen/normeringen');
  };

  const tiles = [
    {
      key: 'masterdata' as const,
      label: t("Masterdata"),
      value: typeof masterDataCount === 'number' ? String(masterDataCount) : t("Data"),
      subtitle: t("WPS, materialen, lassers"),
      icon: DatabaseZap,
      tone: 'primary',
    },
    {
      key: 'organisatie' as const,
      label: t("Organisatie"),
      value: displayCompanyName(companyName),
      subtitle: t("Bedrijfsinstellingen"),
      icon: Settings2,
      tone: 'success',
    },
    {
      key: 'templates' as const,
      label: t("Inspection templates"),
      value: typeof inspectionTemplateCount === 'number' ? String(inspectionTemplateCount) : t("Templates"),
      subtitle: t("Templatebeheer"),
      icon: Layers3,
      tone: 'danger',
    },
    {
      key: 'normeringen' as const,
      label: t("Normeringen"),
      value: 'NEN',
      subtitle: t("Normprofielen"),
      icon: BookMarked,
      tone: 'warning',
    },
  ];

  return (
    <div className="settings-overview-grid" data-no-translate="true">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        const active = currentKey === tile.key;
        return (
          <button
            key={tile.key}
            type="button"
            className={`settings-overview-tile settings-overview-tile-${tile.tone} ${active ? 'is-active' : ''}`}
            aria-pressed={active}
            onClick={() => goTo(tile.key)}
          >
            <span className="settings-overview-icon" aria-hidden="true">
              <Icon size={22} />
            </span>
            <span className="settings-overview-label">{tile.label}</span>
            <strong className="settings-overview-value">{tile.value}</strong>
            <span className="settings-overview-subtitle">{tile.subtitle}</span>
          </button>
        );
      })}
    </div>
  );
}
