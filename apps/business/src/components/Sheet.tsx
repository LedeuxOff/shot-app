import { useEffect, type ReactNode } from 'react';
import { Icon } from './Icon';

/** Модальное окно: на телефоне — шторка снизу на весь экран, на планшете — по центру */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[22px] border border-line bg-panel md:max-w-[480px] md:rounded-[22px]">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
          <h2 className="m-0 flex-1 font-display text-[17px] font-medium">{title}</h2>
          <button type="button" aria-label="Закрыть" onClick={onClose} className="flex size-10 cursor-pointer items-center justify-center rounded-xl border border-line">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
