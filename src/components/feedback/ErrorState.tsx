import { t, useLanguage, translateSystemMessage } from '@/i18n';
import { Button } from '@/components/ui/Button';
export function ErrorState({
  title = t("Er is iets misgegaan."),
  description,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  useLanguage();
  return (
    <div className="state-box state-error" role="alert">
      <strong>{translateSystemMessage(title)}</strong>
      {description ? <p>{translateSystemMessage(description)}</p> : null}
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>{t("Opnieuw proberen")}</Button>
      ) : null}
    </div>
  );
}
