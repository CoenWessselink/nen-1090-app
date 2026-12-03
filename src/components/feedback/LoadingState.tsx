import { t, translateSystemMessage, useLanguage } from '@/i18n';
export function LoadingState({ label = t("Laden...") }: { label?: string }) {
  useLanguage();
  return <div className="state-box">{translateSystemMessage(label)}</div>;
}
