import { t, useLanguage } from '@/i18n';
import React from 'react';

import EnterpriseCard from '../EnterpriseCard';
import EnterpriseTable from '../EnterpriseTable';

interface TemplatesSectionProps {
  rows: any[];
}

export default function TemplatesSection({
  rows,
}: TemplatesSectionProps) {
  useLanguage();
  return (
    <EnterpriseCard title={t("Inspection Templates")}>
      <EnterpriseTable
        rows={rows}
        columns={[
          {
            key: 'id',
            label: t("ID"),
          },
          {
            key: 'name',
            label: t("Template"),
          },
          {
            key: 'standard',
            label: t("Standard"),
          },
        ]}
      />
    </EnterpriseCard>
  );
}
