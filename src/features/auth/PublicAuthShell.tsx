import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import './login-premium.css';
import { WorkPhoto } from '@/components/media/WorkPhoto';

export function PublicAuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="wi-auth">
      <section className="wi-auth-story" aria-label="WeldInspect Pro">
        <WorkPhoto kind="workshop" className="wi-auth-photo" priority />
        <Link to="/login" className="wi-auth-brand">
          <span aria-hidden="true">W</span>
          <strong>WeldInspect Pro</strong>
        </Link>
        <div className="wi-auth-story-copy">
          <h2>Van inspectie naar een onderbouwd dossier.</h2>
          <p>
            Je projecten, controles en documenten in één herkenbare
            werkomgeving.
          </p>
        </div>
        <div className="wi-auth-story-foot">
          <ShieldCheck size={17} aria-hidden="true" />
          <span>WeldInspect Pro · beveiligde toegang</span>
        </div>
      </section>
      <section className="wi-auth-content">
        <div className="wi-auth-form">{children}</div>
        <a className="wi-auth-home" href="https://weldinspectpro.com/">
          Naar WeldInspect Pro
        </a>
      </section>
    </main>
  );
}
export default PublicAuthShell;
