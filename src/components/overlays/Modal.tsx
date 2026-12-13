import { t, useLanguage } from '@/i18n';
import { PropsWithChildren, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

type ModalSize = 'small' | 'medium' | 'large' | 'fullscreen';

const modalWidths: Record<Exclude<ModalSize, 'fullscreen'>, number> = {
  small: 420,
  medium: 720,
  large: 980,
};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

type DragState = {
  active: boolean;
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

export function Modal({
  open,
  onClose,
  title,
  size = 'medium',
  children,
}: PropsWithChildren<{
  open: boolean;
  onClose: () => void;
  title: string;
  size?: ModalSize;
}>) {
  useLanguage();
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const panelRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const frameRef = useRef<number | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setPortalHost(document.body);
  }, []);

  useEffect(() => {
    if (!open) {
      setOffset({ x: 0, y: 0 });
      dragStateRef.current = null;
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open || !portalHost) return undefined;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const focusable = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
        ) || [],
      ).filter((el) => !el.hidden && el.getAttribute('aria-hidden') !== 'true');
    const frame = window.requestAnimationFrame(() => {
      // A user can already have selected a field before this frame runs.
      // Preserve that choice so opening the dialog cannot interrupt typing.
      if (!panel?.contains(document.activeElement))
        (focusable()[0] || panel)?.focus();
    });
    const keydown = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[data-wi-dialog]');
      if (dialogs[dialogs.length - 1] !== panel) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
      if (event.key === 'Tab') {
        const elements = focusable();
        const first = elements[0];
        const last = elements[elements.length - 1];
        if (!first) {
          event.preventDefault();
          panel?.focus();
        } else if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === panel)
        ) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', keydown, true);
      restoreOpenerFocus(panel, previouslyFocused);
    };
  }, [open, portalHost]);

  useEffect(() => {
    if (!open || size === 'fullscreen') return undefined;

    const getBounds = () => {
      if (typeof window === 'undefined') return { x: 0, y: 0 };
      const panelWidth = panelRef.current?.offsetWidth || modalWidths[size];
      const panelHeight =
        panelRef.current?.offsetHeight ||
        Math.min(window.innerHeight - 48, 720);
      return {
        x: Math.max(0, Math.floor((window.innerWidth - panelWidth) / 2) - 24),
        y: Math.max(0, Math.floor((window.innerHeight - panelHeight) / 2) - 24),
      };
    };

    const stopDragging = () => {
      dragStateRef.current = null;
      document.body.classList.remove('modal-dragging');
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state?.active || state.pointerId !== event.pointerId) return;
      event.preventDefault();
      const bounds = getBounds();
      const nextX = state.originX + (event.clientX - state.startX);
      const nextY = state.originY + (event.clientY - state.startY);

      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = window.requestAnimationFrame(() => {
        setOffset({
          x: clamp(nextX, -bounds.x, bounds.x),
          y: clamp(nextY, -bounds.y, bounds.y),
        });
      });
    };

    const handleResize = () => {
      const bounds = getBounds();
      setOffset((current) => ({
        x: clamp(current.x, -bounds.x, bounds.x),
        y: clamp(current.y, -bounds.y, bounds.y),
      }));
    };

    window.addEventListener('pointermove', handlePointerMove, {
      passive: false,
    });
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
    window.addEventListener('blur', stopDragging);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDragging);
      window.removeEventListener('pointercancel', stopDragging);
      window.removeEventListener('blur', stopDragging);
      window.removeEventListener('resize', handleResize);
      stopDragging();
    };
  }, [open, size]);

  if (!open || !portalHost) return null;

  const modal = (
    <div className="overlay-backdrop" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-wi-dialog
        className={`modal-panel modal-${size}`}
        onClick={(event) => event.stopPropagation()}
        style={
          size === 'fullscreen'
            ? undefined
            : { transform: `translate(${offset.x}px, ${offset.y}px)` }
        }
      >
        <div
          ref={headerRef}
          className={`overlay-header ${size === 'fullscreen' ? '' : 'overlay-header-draggable'}`.trim()}
          onPointerDown={(event) => {
            if (size === 'fullscreen') return;
            if (
              (event.target as HTMLElement).closest(
                'button, input, select, textarea, a, [role="button"]',
              )
            )
              return;
            dragStateRef.current = {
              active: true,
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: offset.x,
              originY: offset.y,
            };
            headerRef.current?.setPointerCapture?.(event.pointerId);
            document.body.classList.add('modal-dragging');
            event.preventDefault();
          }}
        >
          <div>
            <h3 id={titleId}>{title}</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t("Sluiten")}
          >
            <X size={16} />
          </button>
        </div>
        <div className="overlay-body">{children}</div>
      </div>
    </div>
  );

  return createPortal(modal, portalHost);
}

// A passive cleanup may run after the user has selected the next input.
function restoreOpenerFocus(panel: HTMLElement | null, opener: HTMLElement | null) {
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement && !panel?.contains(active)) return;
  if (opener?.isConnected) opener.focus();
}
