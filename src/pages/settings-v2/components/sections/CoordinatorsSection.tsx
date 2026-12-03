import { t, useLanguage } from '@/i18n';
import React from 'react';

import AttachmentList from '../AttachmentList';
import EnterpriseCard from '../EnterpriseCard';
import EnterpriseTable from '../EnterpriseTable';

interface CoordinatorsSectionProps {
  rows: any[];
}

export default function CoordinatorsSection({
  rows,
}: CoordinatorsSectionProps) {
  useLanguage();
  return (
    <EnterpriseCard title={t("Weld Coordinators")}>
      <EnterpriseTable
        rows={rows}
        columns={[
          {
            key: 'id',
            label: t("ID"),
          },
          {
            key: 'name',
            label: t("Coordinator"),
          },
        ]}
      />

      {rows.map((row) => (
        <AttachmentList
          key={row.id}
          attachments={row.certificates ?? []}
        />
      ))}
    </EnterpriseCard>
  );
}
