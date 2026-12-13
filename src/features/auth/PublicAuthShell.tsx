import { marketingUrl } from '@/lib/publicSite';
import { t, useLanguage, LanguageSelect } from '@/i18n';
import { getLanguage } from '@/i18n/language';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { authContinuationPath } from './auth-utils';
import { ShieldCheck } from 'lucide-react';
import './login-premium.css';
import { WorkPhoto } from '@/components/media/WorkPhoto';

export function PublicAuthShell({ children }: { children: ReactNode }) {
  useLanguage();
  const location = useLocation();
  return (
    <main className="wi-auth">
      <section className="wi-auth-story" aria-label={t("WeldInspect Pro")}>
        <WorkPhoto kind="workshop" className="wi-auth-photo" priority />
        <Link to={authContinuationPath('/login', location.search)} className="wi-auth-brand">
          <img src="/weldinspect-logo.svg" width="207" height="48" alt="WeldInspectPro" />
        </Link>
        <div className="wi-auth-story-copy">
          <h2>{t("Van inspectie naar een onderbouwd dossier.")}</h2>
          <p>{t("Je projecten, controles en documenten in één herkenbare werkomgeving.")}</p>
        </div>
        <div className="wi-auth-story-foot">
          <ShieldCheck size={17} aria-hidden="true" />
          <span>{t("WeldInspect Pro · beveiligde toegang")}</span>
        </div>
      </section>
      <section className="wi-auth-content">
        <LanguageSelect />
        <div className="wi-auth-form">{children}</div>
        <a className="wi-auth-home" href={marketingUrl('home', getLanguage())}>{t("Naar WeldInspect Pro")}</a>
      </section>
    </main>
  );
}
export default PublicAuthShell;
