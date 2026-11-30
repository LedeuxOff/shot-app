import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../cn';

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string;
  trailing?: ReactNode;
}

export function Field({ label, hint, error, trailing, className, id, ...rest }: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={inputId} className="text-[13px] font-bold">
        {label}
      </label>
      <div
        className={cn(
          'flex h-12 items-center gap-2 rounded-[var(--radius-control)] border bg-input px-3.5 focus-within:border-acc-ink focus-within:ring-4 focus-within:ring-acc-soft',
          error ? 'border-bad' : 'border-line',
        )}
      >
        <input
          id={inputId}
          className={cn('h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:text-muted', className)}
          aria-invalid={Boolean(error) || undefined}
          {...rest}
        />
        {trailing}
      </div>
      {error ? (
        <span className="text-xs font-semibold text-bad">{error}</span>
      ) : hint ? (
        <span className="text-xs leading-snug text-muted">{hint}</span>
      ) : null}
    </div>
  );
}
