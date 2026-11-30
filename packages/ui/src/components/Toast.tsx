import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';

export type ToastTone = 'error' | 'success' | 'info';

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  text?: string;
}

interface ToastApi {
  show: (toast: { tone?: ToastTone; title: string; text?: string; durationMs?: number }) => void;
  error: (title: string, text?: string) => void;
  success: (title: string, text?: string) => void;
}

const Ctx = createContext<ToastApi | null>(null);

const tones: Record<ToastTone, { bar: string; icon: string; path: string }> = {
  error: { bar: 'bg-bad', icon: 'bg-bad-bg text-bad', path: 'M12 8v5M12 16.5v.01' },
  success: { bar: 'bg-ok', icon: 'bg-ok-bg text-ok', path: 'M7 12.5l3.2 3.2L17 9' },
  info: { bar: 'bg-acc', icon: 'bg-acc-soft text-acc-ink', path: 'M12 11v5M12 7.5v.01' },
};

/** Тосты в правом верхнем углу (на мобильном — сверху по центру). Ошибки сервера показываем здесь, а не под полями. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const api = useMemo<ToastApi>(() => {
    const show: ToastApi['show'] = ({ tone = 'info', title, text, durationMs }) => {
      const id = ++seq.current;
      // одинаковый тост подряд не дублируем
      setItems((list) => [...list.filter((t) => t.title !== title || t.text !== text), { id, tone, title, text }].slice(-4));
      window.setTimeout(() => dismiss(id), durationMs ?? (tone === 'error' ? 6000 : 4000));
    };
    return {
      show,
      error: (title, text) => show({ tone: 'error', title, text }),
      success: (title, text) => show({ tone: 'success', title, text }),
    };
  }, [dismiss]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-center gap-2 md:inset-x-auto md:top-5 md:right-5 md:items-end"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto relative flex w-full max-w-sm items-start gap-3 overflow-hidden rounded-[14px] border border-line bg-panel py-3 pr-3 pl-4 text-text shadow-[0_12px_32px_rgb(0_0_0/0.28)] animate-[toast-in_.18s_ease-out]"
          >
            <span className={cn('absolute inset-y-0 left-0 w-1', tones[t.tone].bar)} />
            <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-[10px]', tones[t.tone].icon)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={tones[t.tone].path} />
              </svg>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
              <b className="text-sm leading-snug">{t.title}</b>
              {t.text && <span className="text-[13px] leading-snug text-muted">{t.text}</span>}
            </span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Закрыть"
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-panel-2"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
