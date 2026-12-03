import { t, useLanguage } from '@/i18n';
import { Link } from 'react-router-dom';

type SettingsSection = 'masterdata' | 'organisatie' | 'normeringen' | 'billing';
const sections: Array<{ key: SettingsSection; label: string; to: string }> = [
  { key: 'masterdata', get label() { return t("Stamgegevens"); }, to: '/settings-v2' },
  {
    key: 'organisatie',
    get label() { return t("Organisatie"); },
    to: '/settings-v2?tab=organisatie',
  },
  {
    key: 'normeringen',
    get label() { return t("Normen & templates"); },
    to: '/instellingen/normeringen',
  },
  { key: 'billing', get label() { return t("Abonnement"); }, to: '/billing' },
];
export function SettingsNav({ active }: { active: SettingsSection }) {
  useLanguage();
  return (
    <nav className="wi-tabs" aria-label={t("Instellingen")}>
      {sections.map((section) => (
        <Link
          key={section.key}
          to={section.to}
          aria-current={section.key === active ? 'page' : undefined}
        >
          {section.label}
        </Link>
      ))}
    </nav>
  );
}
export const masterDataSections = [
  { key: 'wps', get label() { return t("WPS / WPQR"); } },
  { key: 'materials', get label() { return t("Materialen"); } },
  { key: 'welders', get label() { return t("Lassers"); } },
  { key: 'weld-coordinators', get label() { return t("Lascoördinatoren"); } },
  { key: 'inspection-templates', get label() { return t("Inspectietemplates"); } },
] as const;
export type MasterDataSection = (typeof masterDataSections)[number]['key'];
export function MasterDataNav({ active }: { active: MasterDataSection }) {
  useLanguage();
  return (
    <nav className="wi-subnav" aria-label={t("Stamgegevens")}>
      {masterDataSections.map((section) => (
        <Link
          key={section.key}
          to={
            section.key === 'inspection-templates'
              ? '/instellingen/templates'
              : '/settings-v2?section=' + section.key
          }
          aria-current={section.key === active ? 'page' : undefined}
        >
          {section.label}
        </Link>
      ))}
    </nav>
  );
}
