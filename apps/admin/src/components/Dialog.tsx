import { useEffect, type ReactNode } from 'react';

/** Модальное окно по центру; закрывается по Esc и клику мимо */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="relative flex w-full max-w-[460px] flex-col gap-4 rounded-[20px] border border-line bg-panel p-6">
        <h2 className="m-0 font-display text-lg font-medium">{title}</h2>
        {children}
      </div>
    </div>
  );
}
