import {
  SettingsNav,
  MasterDataNav,
} from '@/features/instellingen/components/SettingsNav';
import { InspectionTemplatesManager } from '@/features/instellingen/components/InspectionTemplatesManager';
import { MobilePageScaffold } from '@/features/mobile/MobilePageScaffold';
export function InspectionTemplatesPage() {
  return (
    <MobilePageScaffold
      title="Instellingen"
      subtitle="Inspectietemplates voor jouw organisatie."
    >
      <div className="settings-page wi-stack">
        <SettingsNav active="masterdata" />
        <div className="wi-settings-layout">
          <MasterDataNav active="inspection-templates" />
          <div className="wi-settings-content">
            <InspectionTemplatesManager />
          </div>
        </div>
      </div>
    </MobilePageScaffold>
  );
}
