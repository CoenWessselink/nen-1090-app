import { t, useLanguage } from '@/i18n';

export default function Breadcrumb({ project }: any) {
  useLanguage();
  return <span>{project?.name || t("Project")}</span>;
}
