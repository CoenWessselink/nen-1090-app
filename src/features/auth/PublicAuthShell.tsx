import { marketingUrl } from '@/lib/publicSite';
import { t, useLanguage, LanguageSelect } from '@/i18n';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { authContinuationPath } from './auth-utils';
import './login-premium.css';

export function PublicAuthShell({ children, showDemo = false }: { children: ReactNode; showDemo?: boolean }) {
  const language = useLanguage();
  const location = useLocation();
  return (
    <main className="wi-auth">
      <section className="wi-auth-form">
        <Link to={authContinuationPath('/login', location.search)} className="wi-auth-brand">
          <img src="/favicon.svg" width="38" height="38" alt="" />
          WeldInspectPro
        </Link>
        {children}
        <a className="wi-auth-contact" href="mailto:info@weldinspectpro.com">info@weldinspectpro.com</a>
      </section>
      <footer className="wi-auth-footer">
        <a href={marketingUrl('home', language)}>WeldInspectPro</a>
        {showDemo && <a href={'/demo/?lang=' + language}>{t("Demo openen")}</a>}
        <LanguageSelect />
      </footer>
    </main>
  );
}
export default PublicAuthShell;
