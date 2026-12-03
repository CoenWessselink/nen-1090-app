import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { t, useLanguage } from '@/i18n';
import { projectBasisPath, type ProjectFlowArea, type ProjectFlowStep } from './projectFlowModel';
import './project-flow.css';

export function ProjectFlowNavigation({ projectId, active, writable = true, support = false, onSetupStep, busy = false }: {
  projectId?: string;
  active: ProjectFlowArea;
  writable?: boolean;
  support?: boolean;
  onSetupStep?: (step: 0 | 1) => void;
  busy?: boolean;
}) {
  useLanguage();
  const base = projectId ? `/projecten/${encodeURIComponent(projectId)}` : '';
  const steps: Array<{ key: ProjectFlowStep; title: string; short: string; to: string }> = [
    { key: 'overzicht', title: t('Project'), short: t('Project'), to: `${base}/overzicht` },
    { key: 'uitgangspunten', title: t('Uitgangspunten'), short: t('Basis'), to: projectId ? projectBasisPath(projectId, writable && !support) : '' },
    { key: 'lassen', title: t('Lassen controleren'), short: t('Lassen'), to: `${base}/lassen` },
    { key: 'ce-v2', title: t('Rapportage'), short: t('Rapport'), to: `${base}/ce-v2` },
  ];
  return (
    <div className="wi-project-flow">
      <nav className="wi-project-flow-steps" aria-label={t('Projectstappen')}>
        {steps.map((step, index) => {
          const selected = active === step.key;
          const contents = <><span className="wi-project-step-number">{index + 1}</span><span className="wi-project-step-title"><span className="wi-project-step-full">{step.title}</span><span className="wi-project-step-short" aria-hidden="true">{step.short}</span>{selected ? <small>{t('Je bent hier')}</small> : null}</span>{index < 3 ? <ChevronRight className="wi-project-step-arrow" size={14} aria-hidden="true" /> : null}</>;
          const className = `wi-project-step${selected ? ' active' : ''}`;
          return onSetupStep && index < 2 ? (
            <button type="button" className={className} key={step.key} aria-current={selected ? 'step' : undefined} aria-label={`${index + 1} · ${step.title}`} disabled={busy} onClick={() => onSetupStep(index as 0 | 1)}>{contents}</button>
          ) : !projectId || busy ? (
            <span className={`${className} unavailable`} key={step.key} aria-disabled="true" aria-label={`${index + 1} · ${step.title}`}>{contents}</span>
          ) : <Link className={className} key={step.key} to={step.to} aria-current={selected ? 'step' : undefined} aria-label={`${index + 1} · ${step.title}`}>{contents}</Link>;
        })}
      </nav>
      {projectId ? <nav className="wi-project-flow-secondary" aria-label={t('Projectonderdelen')}>
        {!support ? <Link to={`${base}/documenten`} aria-current={active === 'documenten' ? 'page' : undefined}>{t('Documenten')}</Link> : null}
        <Link to={`${base}/overzicht#onderdelen`} aria-current={active === 'onderdelen' ? 'page' : undefined}>{t('Onderdelen')}</Link>
        <Link to={`${base}/historie`} aria-current={active === 'historie' ? 'page' : undefined}>{t('Historie')}</Link>
      </nav> : null}
    </div>
  );
}
