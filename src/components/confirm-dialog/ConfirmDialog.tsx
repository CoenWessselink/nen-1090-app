import { t, useLanguage } from '@/i18n';
import { useState, useEffect } from 'react';
import { Modal } from '@/components/overlays/Modal';
import { Button } from '@/components/ui/Button';
import { InlineMessage } from '@/components/feedback/InlineMessage';
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = t("Bevestigen"),
  cancelLabel = t("Annuleren"),
  danger = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) {
      setBusy(false);
      setError(null);
    }
  }, [open]);
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("De actie is niet uitgevoerd. Probeer opnieuw."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={title}
      size="small"
    >
      <div className="confirm-dialog-copy">
        <p>{description}</p>
        {error ? <InlineMessage tone="danger">{error}</InlineMessage> : null}
        <div className="toolbar-cluster">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? t("Bezig…") : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
