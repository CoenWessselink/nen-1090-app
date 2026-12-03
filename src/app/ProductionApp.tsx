import { t } from '@/i18n';
import { Suspense } from 'react';
import { AppProviders } from '@/app/providers/AppProviders';
import { AppRouter } from '@/app/router/AppRouter';
import { ErrorBoundary } from '@/components/error/ErrorBoundary';
import { installCeReportPdfTitle } from '@/lib/ce-report-pdf-title';
import { initSentry } from '@/lib/sentry';
import { clearUnconsentedAnalyticsIdentifiers } from '@/lib/privacy';

clearUnconsentedAnalyticsIdentifiers();
void initSentry();
installCeReportPdfTitle();

export default function ProductionApp() {
  return <ErrorBoundary><AppProviders><Suspense fallback={<main className="session-status" role="status">{t('Pagina laden…')}</main>}><AppRouter/></Suspense></AppProviders></ErrorBoundary>;
}
