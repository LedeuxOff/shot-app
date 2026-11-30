import { cn } from '../cn';

export interface SegmentedProps<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  block?: boolean;
  label: string;
}

export function Segmented<T extends string>({ value, options, onChange, block, label }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex gap-0.5 rounded-xl border border-line bg-panel p-[3px]', block && 'w-full')}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-9 cursor-pointer rounded-[9px] px-3.5 text-[13px] font-bold transition',
            block && 'flex-1',
            o.value === value ? 'bg-text text-bg' : 'text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
