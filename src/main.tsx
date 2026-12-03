import { t } from '@/i18n';
import React, { lazy } from 'react';
import ReactDOM from 'react-dom/client';
import '@/styles/global.css';
import '@/styles/report-logo-and-settings-fixes.css';
import '@/styles/ce-report-print-color-fix.css';
import '@/styles/approved-design.css';
import '@/styles/management.css';
import { initializeLanguage } from '@/i18n/language';
import { installLocalizedValidation } from '@/i18n/validation';
import { isPublicDemoPath } from '@/lib/entryMode';
import { EntryErrorBoundary } from '@/components/error/EntryErrorBoundary';

initializeLanguage();
installLocalizedValidation();
// Importing the normal auth store has cleanup side effects. Keep that entire
// dependency graph outside the isolated demo, not merely its rendered UI.
const Entry = isPublicDemoPath(window.location.pathname)
  ? lazy(() => import('@/features/demo/DemoEntry'))
  : lazy(() => import('@/app/ProductionApp'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <EntryErrorBoundary>
    <React.Suspense fallback={<main className="session-status" role="status">{t('Pagina laden…')}</main>}>
      <Entry />
    </React.Suspense>
    </EntryErrorBoundary>
  </React.StrictMode>,
);
