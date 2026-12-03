import { t, useLanguage } from '@/i18n';
import React from 'react';

import AttachmentList from '../AttachmentList';
import EnterpriseCard from '../EnterpriseCard';

interface CompanySectionProps {
  company: any;
}

export default function CompanySection({
  company,
}: CompanySectionProps) {
  useLanguage();
  return (
    <EnterpriseCard title={t("Company")}>
      <div className="enterprise-settings-grid">
        <div>
          <strong>{t("Name")}</strong>
          <div>{company?.name ?? '-'}</div>
        </div>

        <div>
          <strong>{t("ID")}</strong>
          <div>{company?.id ?? '-'}</div>
        </div>
      </div>

      <AttachmentList attachments={company?.attachments ?? []} />
    </EnterpriseCard>
  );
}
