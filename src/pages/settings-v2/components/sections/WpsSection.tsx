import { t, useLanguage } from '@/i18n';
import React from 'react';

import EnterpriseCard from '../EnterpriseCard';
import EnterpriseTable from '../EnterpriseTable';

interface WpsSectionProps {
  rows: any[];
}

export default function WpsSection({ rows }: WpsSectionProps) {
  useLanguage();
  return (
    <EnterpriseCard title={t("WPS")}>
      <EnterpriseTable
        rows={rows}
        columns={[
          {
            key: 'id',
            label: t("ID"),
          },
          {
            key: 'name',
            label: t("Name"),
          },
        ]}
      />
    </EnterpriseCard>
  );
}
