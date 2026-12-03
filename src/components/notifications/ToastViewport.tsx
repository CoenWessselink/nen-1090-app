import { useEffect } from 'react';
import { translateSystemMessage, useLanguage } from '@/i18n';
import { useUiStore } from '@/app/store/ui-store';

export function ToastViewport() {
  useLanguage();
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);

  useEffect(() => {
    const timers = toasts.map((toast) => window.setTimeout(() => dismissToast(toast.id), 3500));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [dismissToast, toasts]);

  return (
    <div className="toast-viewport" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item ${toast.tone || 'info'}`}>
          <strong>{translateSystemMessage(toast.title)}</strong>
          {toast.description ? <span>{translateSystemMessage(toast.description)}</span> : null}
        </div>
      ))}
    </div>
  );
}
