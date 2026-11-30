import { cn } from '../cn';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** Переключатель. label обязателен — для скринридеров (визуально не показывается). */
export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-[26px] w-11 shrink-0 cursor-pointer rounded-full transition disabled:opacity-50',
        checked ? 'bg-acc' : 'bg-ghost',
      )}
    >
      <span
        className={cn(
          'absolute top-[3px] size-5 rounded-full shadow transition-all',
          checked ? 'left-[21px] bg-on-acc' : 'left-[3px] bg-white',
        )}
      />
    </button>
  );
}
