/**
 * Badge — compact status label. Caption size (12px). Never below 12px.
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
  neutral: 'badge border border-border bg-sal text-text',
};

export function Badge({ tone = 'neutral', children, className = '' }: Props) {
  return <span className={`${toneClass[tone]} ${className}`.trim()}>{children}</span>;
}

export default Badge;
