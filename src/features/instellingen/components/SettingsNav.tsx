import { Link } from 'react-router-dom';

type SettingsSection = 'masterdata' | 'organisatie' | 'normeringen' | 'billing';
const sections: Array<{ key: SettingsSection; label: string; to: string }> = [
  { key: 'masterdata', label: 'Stamgegevens', to: '/settings-v2' },
  {
    key: 'organisatie',
    label: 'Organisatie',
    to: '/settings-v2?tab=organisatie',
  },
  {
    key: 'normeringen',
    label: 'Normen & templates',
    to: '/instellingen/normeringen',
  },
  { key: 'billing', label: 'Abonnement', to: '/billing' },
];
export function SettingsNav({ active }: { active: SettingsSection }) {
  return (
    <nav className="wi-tabs" aria-label="Instellingen">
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
  { key: 'wps', label: 'WPS / WPQR' },
  { key: 'materials', label: 'Materialen' },
  { key: 'welders', label: 'Lassers' },
  { key: 'weld-coordinators', label: 'Lascoördinatoren' },
  { key: 'inspection-templates', label: 'Inspectietemplates' },
] as const;
export type MasterDataSection = (typeof masterDataSections)[number]['key'];
export function MasterDataNav({ active }: { active: MasterDataSection }) {
  return (
    <nav className="wi-subnav" aria-label="Stamgegevens">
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
