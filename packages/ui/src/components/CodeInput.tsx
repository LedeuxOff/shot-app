import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '../cn';

export interface CodeInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Вызывается, когда введены все цифры */
  onComplete?: (value: string) => void;
  length?: number;
  tone?: 'default' | 'ok';
  disabled?: boolean;
  autoFocus?: boolean;
  label: string;
}

/**
 * Код по клеткам. Ввод всегда идёт в первую пустую клетку, Backspace стирает последнюю цифру,
 * вставка из буфера раскладывает цифры по клеткам.
 */
export function CodeInput({ value, onChange, onComplete, length = 6, tone = 'default', disabled, autoFocus, label }: CodeInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const focusAt = (i: number) => refs.current[Math.max(0, Math.min(i, length - 1))]?.focus();

  const set = (next: string) => {
    const v = next.replace(/\D/g, '').slice(0, length);
    onChange(v);
    focusAt(v.length);
    if (v.length === length) onComplete?.(v);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      set(value.slice(0, -1));
    } else if (/^\d$/.test(e.key)) {
      e.preventDefault();
      if (value.length < length) set(value + e.key);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    set(e.clipboardData.getData('text'));
  };

  return (
    <div role="group" aria-label={label} className="flex gap-1.5 md:gap-2">
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          aria-label={`${label}: цифра ${i + 1}`}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && i === 0}
          disabled={disabled}
          value={value[i] ?? ''}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          // мобильные клавиатуры не всегда шлют keydown с цифрой — подстрахуемся
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '');
            if (d && value.length < length) set(value + d);
          }}
          onFocus={() => i !== Math.min(value.length, length - 1) && focusAt(value.length)}
          className={cn(
            'h-[52px] w-full max-w-[52px] min-w-0 flex-1 rounded-xl border bg-input text-center font-display text-[22px] font-bold text-text caret-transparent outline-none md:h-[58px]',
            'focus:border-[1.5px] focus:border-acc-ink focus:ring-4 focus:ring-acc-soft disabled:opacity-60',
            tone === 'ok' ? 'border-ok' : 'border-line',
          )}
        />
      ))}
    </div>
  );
}
