import type { HTMLAttributes } from 'react';
import { cn } from '../cn';

export type BadgeTone = 'ok' | 'warn' | 'bad' | 'acc' | 'muted';

const tones: Record<BadgeTone, string> = {
  ok: 'bg-ok-bg text-ok',
  warn: 'bg-warn-bg text-warn',
  bad: 'bg-bad-bg text-bad',
  acc: 'bg-acc-soft text-acc-ink',
  muted: 'bg-panel-2 text-muted',
};

export function Badge({ tone = 'muted', className, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}
