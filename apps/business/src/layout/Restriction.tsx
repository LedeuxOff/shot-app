import { useEffect, useRef } from 'react';
import { Button } from '@shot/ui';
import { SUPPORT_EMAIL, type VenueRestriction } from '@shot/shared';
import { useSession } from '@/app/session';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
const until = (iso: string | null) => (iso ? `до ${fmt(iso)}` : 'бессрочно');
const Until = (iso: string | null) => (iso ? `До ${fmt(iso)}` : 'Бессрочно');

/** Бан: окно поверх кабинета, закрыть нельзя — только сменить заведение или выйти */
export function BannedScreen() {
  const { session, venue, setVenueId, signOut } = useSession();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  if (!venue?.restriction) return null;
  const r = venue.restriction;
  const others = session?.venues.filter((v) => v.id !== venue.id && v.restriction?.kind !== 'banned') ?? [];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="ban-title" aria-describedby="ban-text">
      <div ref={box} tabIndex={-1} className="flex w-full max-w-[480px] flex-col gap-4 rounded-[22px] border border-line bg-panel p-6 outline-none md:p-7">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-bad-bg text-bad" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 018 0v4" />
          </svg>
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 id="ban-title" className="m-0 font-display text-[22px] font-bold">
            «{venue.name}» заблокировано
          </h1>
          <span className="text-sm font-bold text-bad">{Until(r.until)}</span>
        </div>
        <div id="ban-text" className="flex flex-col gap-3 text-sm leading-[1.5]">
          {r.reason && (
            <span className="rounded-xl bg-panel-2 px-3.5 py-3">
              <span className="text-muted">Причина: </span>
              {r.reason}
            </span>
          )}
          <span className="text-muted">
            Заведение скрыто из Shot, действия в кабинете недоступны. Непогашенные угощения вернули гостям, выплаты заморожены до снятия блокировки.
          </span>
          <span>
            Чтобы разобраться, напишите в поддержку:{' '}
            <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Блокировка «${venue.name}»`)}`} className="font-bold text-acc-ink">
              {SUPPORT_EMAIL}
            </a>
          </span>
        </div>
        {others.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-bold">Другие заведения</span>
            {others.map((v) => (
              <button key={v.id} type="button" onClick={() => void setVenueId(v.id)} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-left hover:bg-panel-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] font-display text-sm font-bold text-[#0B0B0D]" style={{ background: v.color }}>
                  {v.initial}
                </span>
                <b className="text-sm">{v.name}</b>
              </button>
            ))}
          </div>
        )}
        <Button variant="ghost" size="lg" block onClick={() => void signOut()}>
          Выйти
        </Button>
      </div>
    </div>
  );
}

/** Приостановка: кабинет работает, но гости заведение не видят */
export function BlockedBanner({ r }: { r: VenueRestriction }) {
  return (
    <div role="status" className="rounded-[14px] border border-warn/40 bg-warn-bg px-4 py-3 text-sm leading-[1.5]">
      <b>Заведение приостановлено {r.until ? `${until(r.until)} ` : ''}на проверку</b> — гости не видят его на карте и не могут покупать угощения. Купленные можно гасить как обычно.
      {r.reason && ` Причина: ${r.reason}.`} Вопросы — {SUPPORT_EMAIL}.
    </div>
  );
}
