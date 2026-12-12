/**
 * EmptyState — reason plus the next action when a list has nothing to show.
 * Props: title, description?, action? { label, onClick }.
 */
import type { ReactNode } from 'react';
import { Button } from './Button';

type Props = {
  title: string;
  description?: ReactNode;
  action?: { label: string; onClick: () => void };
  className?: string;
};

export function EmptyState({ title, description, action, className = '' }: Props) {
  return (
    <div className={`card space-y-3 text-center ${className}`.trim()}>
      <p className="text-body font-semibold text-text">{title}</p>
      {description ? <p className="text-body text-text-muted">{description}</p> : null}
      {action ? (
        <Button type="button" variant="secondary" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

export default EmptyState;
