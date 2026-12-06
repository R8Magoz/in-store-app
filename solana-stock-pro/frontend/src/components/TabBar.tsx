/**
 * TabBar — bottom/primary navigation. Active state uses colour + indicator + aria-current="page".
 * Props: items { to, label, icon }, each item ≥ --target-min tall, label ≥ caption (12px).
 * Mounted in WP1; built here for foundations.
 */
import { NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';

export type TabItem = {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
};

type Props = {
  items: TabItem[];
  'aria-label'?: string;
  className?: string;
};

export function TabBar({ items, className = '', 'aria-label': ariaLabel = 'Principal' }: Props) {
  return (
    <nav
      className={`flex w-full items-stretch gap-1 border-t border-border bg-sal px-2 py-1 ${className}`.trim()}
      aria-label={ariaLabel}
    >
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            [
              'relative flex min-h-[var(--target-min)] flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] px-2 text-center text-[length:var(--text-caption)] font-semibold',
              isActive ? 'bg-teja text-sal' : 'text-text-muted hover:text-text hover:bg-alpha-teja-7',
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <span aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-sal"
                />
              ) : null}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

export default TabBar;
