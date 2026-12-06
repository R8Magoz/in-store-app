/**
 * Toast — polite live region for save success and short feedback.
 * Props: message, tone success|error|warning|info, onDismiss? (optional close control).
 * Success is never colour alone: message text is required.
 */
import type { ReactNode } from 'react';

type Tone = 'success' | 'error' | 'warning' | 'info';

type Props = {
  message: ReactNode;
  tone?: Tone;
  className?: string;
};

const toneClass: Record<Tone, string> = {
  success: 'toast toast--success',
  error: 'toast toast--error',
  warning: 'toast toast--warning',
  info: 'toast toast--info',
};

export function Toast({ message, tone = 'info', className = '' }: Props) {
  return (
    <div className={`${toneClass[tone]} ${className}`.trim()} role="status" aria-live="polite">
      {message}
    </div>
  );
}

export default Toast;
