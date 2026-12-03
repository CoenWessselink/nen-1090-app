import { PropsWithChildren, ReactNode } from 'react';
import { translateSystemMessage, useLanguage } from '@/i18n';

export function FormField({ label, error, children, hint }: PropsWithChildren<{ label: string; error?: string; hint?: ReactNode }>) {
  useLanguage();
  return (
    <label className="field-shell">
      <div className="field-label-row">
        <span>{label}</span>
        {hint ? <small>{hint}</small> : null}
      </div>
      {children}
      {error ? <small className="field-error">{translateSystemMessage(error)}</small> : null}
    </label>
  );
}
