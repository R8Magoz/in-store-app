/**
 * Card — surface container using the brand card token (radius 11, pad 14, elevation).
 * Props: children, className?, as 'article'|'div'|'section'|'li' (default div).
 */
import type { HTMLAttributes, ReactNode } from 'react';

type Props = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  as?: 'article' | 'div' | 'section' | 'li';
};

export function Card({ children, className = '', as: Tag = 'div', ...rest }: Props) {
  return (
    <Tag className={`card ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  );
}

export default Card;
