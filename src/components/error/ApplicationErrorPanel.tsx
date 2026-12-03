import { t, useLanguage } from '@/i18n';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

export function isPageLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS for|Loading chunk \S+ failed/i.test(
    error.message,
  );
}

export function ApplicationErrorPanel({
  error,
  onReload = () => window.location.reload(),
}: {
  error: unknown;
  onReload?: () => void;
}) {
  useLanguage();
  const isPageLoad = isPageLoadError(error);
  const requestId = error instanceof ApiError ? error.requestId : null;

  return (
    <div className="page-stack">
      <Card>
        <div className="empty-state" role="alert">
          <h1>{isPageLoad ? t("De pagina kon niet worden geladen") : t("Er is iets misgegaan")}</h1>
          <p>
            {isPageLoad
              ? t("Dit onderdeel is mogelijk vernieuwd of de verbinding is onderbroken. Laad de app opnieuw om verder te gaan.")
              : t("Deze pagina werkt op dit moment niet. Laad de app opnieuw. Blijft dit gebeuren? Neem dan contact op met de beheerder.")}
          </p>
          <p>{t("Bij opnieuw laden kunnen niet-opgeslagen wijzigingen verloren gaan.")}</p>
          {requestId ? (
            <p className="list-subtle" style={{ wordBreak: 'break-all', fontFamily: 'ui-monospace, monospace' }}>{t("Referentie: ")}{requestId}
              <Button
                variant="secondary"
                style={{ marginLeft: 8 }}
                type="button"
                onClick={() => void navigator.clipboard?.writeText(requestId).catch(() => undefined)}
              >{t("Kopiëren")}</Button>
            </p>
          ) : null}
          {/* Recovery is explicitly user initiated: never reload a dirty form
              or retry a failed module automatically after a deployment. */}
          <Button type="button" onClick={onReload}>{t("App opnieuw laden")}</Button>
        </div>
      </Card>
    </div>
  );
}
