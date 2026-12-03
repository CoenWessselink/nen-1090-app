import { Component, type PropsWithChildren } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { getLanguage, setLanguage, validLanguage } from '@/i18n/language';
import { t } from '@/i18n';
import { DemoWorkspace } from './DemoWorkspace';

// This entry imports no production providers, session store or API transport.
// A demo visit never bootstraps or modifies a customer's authenticated workspace.
class DemoErrorBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    if (this.state.failed) return <DemoErrorPanel/>;
    return this.props.children;
  }
}
function DemoErrorPanel() {
  return <main className="session-status" role="alert"><h1>{t('De demo kon niet worden geladen')}</h1><p>{t('Je bewaarde voorbeeldgegevens blijven in deze browser staan. Laad de demo opnieuw om verder te gaan.')}</p><button className="btn btn-primary" onClick={() => window.location.reload()}>{t('Demo opnieuw laden')}</button><a className="btn btn-secondary" href={`/login?lang=${getLanguage()}`}>{t('Inloggen')}</a></main>;
}
const router = createBrowserRouter([{ path: '/demo/*', element: <DemoWorkspace/>, errorElement: <DemoErrorPanel/> }]);
router.subscribe(state => {
  const language = validLanguage(new URLSearchParams(state.location.search).get('lang'));
  if (language && language !== getLanguage()) setLanguage(language, false);
});
export default function DemoEntry() {
  return <DemoErrorBoundary><RouterProvider router={router}/></DemoErrorBoundary>;
}
