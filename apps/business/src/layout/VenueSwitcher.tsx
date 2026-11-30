import { useEffect, useRef, useState } from 'react';
import { cn } from '@shot/ui';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';

import { PLAN_LABEL, ROLE_LABEL } from './labels';

/** compact — иконка-кнопка для узкой полосы меню на планшете */
export function VenueSwitcher({ compact = false }: { compact?: boolean }) {
  const { session, venue, setVenueId } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!session || !venue) return null;

  return (
    <div ref={ref} className={cn('relative', compact ? 'self-center' : 'w-full')}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Сменить заведение"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex cursor-pointer items-center rounded-[14px] border text-left transition',
          compact ? 'size-13 justify-center rounded-2xl bg-input' : 'w-full gap-2.5 py-2 pr-2.5 pl-2',
          compact ? (open ? 'border-acc-ink' : 'border-line') : open ? 'border-line bg-acc-soft' : 'border-line bg-input',
        )}
      >
        <VenueAvatar initial={venue.initial} color={venue.color} logoUrl={venue.logoUrl} size={compact ? 40 : 36} />
        {!compact && (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-sm">{venue.name}</b>
              <span className="text-xs text-muted">
                {ROLE_LABEL[venue.role]} · {PLAN_LABEL[venue.plan]}
              </span>
            </span>
            <Icon name="chevrons" size={16} className="shrink-0 opacity-60" />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-30 flex w-80 max-w-[calc(100vw-32px)] flex-col gap-0.5 rounded-2xl border border-line bg-panel p-2 shadow-[0_18px_50px_rgb(0_0_0/0.35)]',
            compact ? 'top-0 left-[calc(100%+14px)]' : 'top-[calc(100%+8px)] left-0',
          )}
        >
          <span className="px-2.5 pt-2 pb-1.5 text-[11px] font-extrabold tracking-wider text-muted uppercase">
            Ваши заведения
          </span>
          {session.venues.map((v) => (
            <button
              key={v.id}
              role="menuitem"
              type="button"
              onClick={() => {
                void setVenueId(v.id);
                setOpen(false);
              }}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-xl p-2.5 text-left',
                v.id === venue.id ? 'bg-acc-soft' : 'hover:bg-panel-2',
              )}
            >
              <VenueAvatar initial={v.initial} color={v.color} logoUrl={v.logoUrl} size={36} />
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="truncate text-sm">{v.name}</b>
                <span className="text-xs text-muted">
                  {ROLE_LABEL[v.role]} · {PLAN_LABEL[v.plan]} · {v.now}
                </span>
              </span>
              {v.id === venue.id && <span className="font-black text-acc-ink">✓</span>}
            </button>
          ))}
          <span className="mx-1 my-1.5 h-px bg-line" />
          <button type="button" role="menuitem" className="flex cursor-pointer items-center gap-3 rounded-xl p-2.5 text-sm font-bold text-acc-ink hover:bg-panel-2">
            <span className="flex size-9 items-center justify-center rounded-[11px] border-[1.5px] border-dashed border-line text-xl">+</span>
            Добавить заведение
          </button>
        </div>
      )}
    </div>
  );
}

export function VenueAvatar({ initial, color, size, logoUrl }: { initial: string; color: string; size: number; logoUrl?: string | null }) {
  const dark = color.toLowerCase() === '#d4ff3a';
  return (
    <span
      className="flex shrink-0 items-center justify-center font-display font-bold"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        fontSize: Math.round(size * 0.45),
        background: logoUrl ? `center / cover url(${logoUrl})` : color,
        color: dark ? '#0b0b0d' : '#fff',
      }}
    >
      {!logoUrl && initial}
    </span>
  );
}
