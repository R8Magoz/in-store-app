/**
 * Dialog — modal with focus trap, Escape to close, body scroll lock, and focus return to the trigger.
 * Props: open, title, children, onClose, primaryAction?, secondaryAction?,
 * destructive? (styles the primary action as danger; safe action is the filled primary).
 * Hierarchy: safe = filled primary; destructive = danger, never more prominent.
 * Order: phone stacked with safe at the bottom; wide screens safe on the right.
 */
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { Button } from './Button';

type Action = {
  label: string;
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
};

type StackedAction = Action & { variant: 'primary' | 'secondary' | 'ghost' };

type Props = {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  primaryAction?: Action;
  secondaryAction?: Action;
  destructive?: boolean;
  /**
   * Full-width buttons stacked in the given order, on every size (e.g. Conteo's leave dialog:
   * Guardar y salir, Seguir contando, Salir sin guardar). Replaces primary and secondary actions.
   */
  stackedActions?: StackedAction[];
};

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  title,
  children,
  onClose,
  primaryAction,
  secondaryAction,
  destructive,
  stackedActions,
}: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusables = panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
    (focusables[0] || panel)?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
      );
      if (nodes.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  // DOM order: top/left first, bottom/right second.
  // Destructive flows: danger first, safe (filled) last → thumb / right.
  // Normal flows: secondary first, primary last.
  const footer = destructive ? (
    <>
      {primaryAction ? (
        <Button
          type="button"
          variant="danger"
          loading={primaryAction.loading}
          disabled={primaryAction.disabled}
          onClick={primaryAction.onClick}
        >
          {primaryAction.label}
        </Button>
      ) : null}
      {secondaryAction ? (
        <Button
          type="button"
          variant="primary"
          disabled={secondaryAction.disabled}
          onClick={secondaryAction.onClick}
        >
          {secondaryAction.label}
        </Button>
      ) : null}
    </>
  ) : (
    <>
      {secondaryAction ? (
        <Button
          type="button"
          variant="secondary"
          disabled={secondaryAction.disabled}
          onClick={secondaryAction.onClick}
        >
          {secondaryAction.label}
        </Button>
      ) : null}
      {primaryAction ? (
        <Button
          type="button"
          variant="primary"
          loading={primaryAction.loading}
          disabled={primaryAction.disabled}
          onClick={primaryAction.onClick}
        >
          {primaryAction.label}
        </Button>
      ) : null}
    </>
  );

  return createPortal(
    <div
      className="modal-overlay"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onCloseRef.current()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="modal-panel outline-none"
        tabIndex={-1}
      >
        <h2 id={titleId} className="text-section font-semibold text-text mb-2">
          {title}
        </h2>
        <div className="text-body text-text space-y-3 mb-4">{children}</div>
        {stackedActions ? (
          <div className="flex flex-col gap-2">
            {stackedActions.map((a) => (
              <Button
                key={a.label}
                type="button"
                variant={a.variant}
                className="w-full justify-center"
                loading={a.loading}
                disabled={a.disabled}
                onClick={a.onClick}
              >
                {a.label}
              </Button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:justify-end gap-2">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default Dialog;
