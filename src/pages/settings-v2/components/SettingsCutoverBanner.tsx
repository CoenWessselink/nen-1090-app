import { t, useLanguage } from '@/i18n';
import React from 'react';

export default function SettingsCutoverBanner() {
  useLanguage();
  return (
    <div className="enterprise-cutover-banner">{t("Settings V2 Runtime Active")}</div>
  );
}
