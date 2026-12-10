/**
 * Badge: status as plain text in its tone colour (14px semibold). No background, border or
 * rounded shape (docs/BRAND.md, "No pill labels for status").
 * Props: tone approved|rejected|pending|neutral, children.
 */
import type { ReactNode } from 'react';

type Tone = 'approved' | 'rejected' | 'pending' | 'neutral';

type Props = {
  tone?: Tone;
  children: ReactNode;
  className?: string;
};

const toneClass: Record<Tone, string> = {
  approved: 'badge badge--approved',
  rejected: 'badge badge--rejected',
  pending: 'badge badge--pending',
  neutral: 'badge badge--neutral',
};

export function Badge({ tone = 'neutral', children, className = '' }: Props) {
  return <span className={`${toneClass[tone]} ${className}`.trim()}>{children}</span>;
}

export default Badge;
