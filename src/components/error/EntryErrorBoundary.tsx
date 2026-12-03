import { Component, type PropsWithChildren } from 'react';
import { t } from '@/i18n';

/** Recovery for an expired entry chunk; deliberately independent of API/auth. */
export class EntryErrorBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() {
    if (this.state.failed) return <main className="session-status" role="alert">
      <h1>{t('De pagina kon niet worden geladen')}</h1>
      <p>{t('Dit onderdeel is mogelijk vernieuwd of de verbinding is onderbroken. Laad de app opnieuw om verder te gaan.')}</p>
      <p>{t('Bij opnieuw laden kunnen niet-opgeslagen wijzigingen verloren gaan.')}</p>
      <button className="btn btn-primary" onClick={() => window.location.reload()}>{t('App opnieuw laden')}</button>
    </main>;
    return this.props.children;
  }
}
