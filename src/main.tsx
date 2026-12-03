import { t } from '@/i18n';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppProviders } from '@/app/providers/AppProviders';
import { AppRouter } from '@/app/router/AppRouter';
import { ErrorBoundary } from '@/components/error/ErrorBoundary';
import '@/styles/global.css';
import '@/styles/report-logo-and-settings-fixes.css';
import '@/styles/ce-report-print-color-fix.css';
import '@/styles/approved-design.css';
import '@/styles/management.css';
import { installCeReportPdfTitle } from '@/lib/ce-report-pdf-title';
import { initSentry } from '@/lib/sentry';
import { clearUnconsentedAnalyticsIdentifiers } from '@/lib/privacy';
import { initializeLanguage } from '@/i18n/language';
import { installLocalizedValidation } from '@/i18n/validation';

clearUnconsentedAnalyticsIdentifiers();
initializeLanguage();
installLocalizedValidation();
void initSentry();
installCeReportPdfTitle();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AppProviders>
        <React.Suspense
          fallback={
            <main className="session-status" role="status">{t("Pagina laden…")}</main>
          }
        >
          <AppRouter />
        </React.Suspense>
      </AppProviders>
    </ErrorBoundary>
  </React.StrictMode>,
);
