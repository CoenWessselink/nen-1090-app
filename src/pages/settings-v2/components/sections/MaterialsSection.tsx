import { t, useLanguage } from '@/i18n';
import React from 'react';

import EnterpriseCard from '../EnterpriseCard';
import EnterpriseTable from '../EnterpriseTable';

interface MaterialsSectionProps {
  rows: any[];
}

export default function MaterialsSection({ rows }: MaterialsSectionProps) {
  useLanguage();
  return (
    <EnterpriseCard title={t("Materials")}>
      <EnterpriseTable
        rows={rows}
        columns={[
          {
            key: 'id',
            label: t("ID"),
          },
          {
            key: 'name',
            label: t("Material"),
          },
        ]}
      />
    </EnterpriseCard>
  );
}
