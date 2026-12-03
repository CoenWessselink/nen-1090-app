import { t, useLanguage } from '@/i18n';
import './legal-footer.css';

export function LegalFooter() {
  useLanguage();
  return <footer className="wi-legal-footer customer-subtle" aria-label={t('Voorwaarden en privacy')}>
    <a href="https://weldinspectpro.com/terms/" target="_blank" rel="noopener noreferrer">{t('Voorwaarden')}</a>
    <a href="https://weldinspectpro.com/privacy/" target="_blank" rel="noopener noreferrer">{t('Privacy')}</a>
    <a href="https://weldinspectpro.com/cookies/" target="_blank" rel="noopener noreferrer">{t('Cookies en voorkeuren')}</a>
  </footer>;
}
