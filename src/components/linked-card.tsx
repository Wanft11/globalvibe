import type { HTMLAttributes, ReactNode } from 'react';

type Props = HTMLAttributes<HTMLElement> & {
  as?: 'article' | 'li' | 'div';
  href?: string;
  linkLabel: string;
  children: ReactNode;
};

/** A native link covers the reading surface; other controls stay above it. */
export function LinkedCard({ as: Tag = 'article', href, linkLabel, className = '', children, ...props }: Props) {
  return <Tag {...props} className={`${className}${href ? ' linked-card' : ''}`}>
    {href && <a className="card-surface-link" href={href} target="_blank" rel="noopener noreferrer" aria-label={linkLabel}>
      <span className="sr-only">{linkLabel}</span>
    </a>}
    {children}
  </Tag>;
}
