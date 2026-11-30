import type { HTMLAttributes } from 'react';
import { cn } from '../cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-panel p-4 md:p-5',
        className,
      )}
      {...rest}
    />
  );
}
