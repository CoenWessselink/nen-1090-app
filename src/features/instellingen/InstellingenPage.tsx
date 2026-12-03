import { t, useLanguage } from '@/i18n';
import { useSearchParams, Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { useSession } from '@/app/session/SessionContext';
import {
  useMaterials,
  useWeldCoordinators,
  useWelders,
  useWps,
} from '@/hooks/useSettings';
import { MasterDataManager } from '@/features/instellingen/components/MasterDataManager';
import { CompanySettingsCard } from '@/features/instellingen/components/CompanySettingsCard';
import { InspectionTemplatesManager } from '@/features/instellingen/components/InspectionTemplatesManager';
import {
  MasterDataNav,
  masterDataSections,
  SettingsNav,
  type MasterDataSection,
} from '@/features/instellingen/components/SettingsNav';
import { MobilePageScaffold } from '@/features/mobile/MobilePageScaffold';

export function InstellingenPage() {
  useLanguage();
  const [params] = useSearchParams();
  const organisation = params.get('tab') === 'organisatie';
  const requested = params.get('section');
  const section: MasterDataSection = masterDataSections.some(
    (item) => item.key === requested,
  )
    ? (requested as MasterDataSection)
    : 'wps';
  const { user, role } = useSession();
  const wps = useWps(!organisation && section === 'wps');
  const materials = useMaterials(!organisation && section === 'materials');
  const welders = useWelders(!organisation && section === 'welders');
  const coordinators = useWeldCoordinators(
    !organisation && section === 'weld-coordinators',
  );
  const lists = { wps, materials, welders, 'weld-coordinators': coordinators };
  const selected = section !== 'inspection-templates' ? lists[section] : null;
  const title =
    masterDataSections.find((item) => item.key === section)?.label ||
    t("Stamgegevens");
  return (
    <MobilePageScaffold
      title={t("Instellingen")}
      subtitle={t("Beheer de gegevens die je in projecten en inspecties gebruikt.")}
    >
      <div className="settings-page wi-stack">
        <SettingsNav active={organisation ? 'organisatie' : 'masterdata'} />
        {organisation ? (
          <div className="wi-grid-2 wi-settings-organisation">
            <CompanySettingsCard />
            <Card>
              <h2>{t("Mijn account")}</h2>
              <dl className="wi-details">
                <dt>{t("Naam")}</dt>
                <dd>{user?.name || t("Niet ingevuld")}</dd>
                <dt>{t("E-mail")}</dt>
                <dd>{user?.email || t("Onbekend")}</dd>
                <dt>{t("Organisatie")}</dt>
                <dd>{user?.tenantDisplayName || user?.tenant || t("Onbekend")}</dd>
                <dt>{t("Rol")}</dt>
                <dd>
                  {String(role || t("Onbekend"))
                    .toLowerCase()
                    .replace(/_/g, ' ')}
                </dd>
              </dl>
              <Link className="btn btn-secondary" to="/change-password">{t("Wachtwoord wijzigen")}</Link>
            </Card>
          </div>
        ) : (
          <div className="wi-settings-layout">
            <MasterDataNav active={section} />
            <div className="wi-settings-content">
              {selected ? (
                <MasterDataManager
                  key={section}
                  title={title}
                  type={section}
                  rows={selected.data?.items || []}
                  isLoading={selected.isLoading}
                  isError={selected.isError}
                  refetch={selected.refetch}
                />
              ) : (
                <InspectionTemplatesManager />
              )}
            </div>
          </div>
        )}
      </div>
    </MobilePageScaffold>
  );
}
