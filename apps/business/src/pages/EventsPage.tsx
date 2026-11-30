import { useState } from 'react';
import { Badge, Button, cn } from '@shot/ui';
import { EVENT_TABS, formatRub, type EventTab, type OrgEvent } from '@shot/shared';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { PageHeader } from '@/layout/PageHeader';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useEvents } from '@/features/events/api';
import { EventForm } from '@/features/events/EventForm';
import { coverStyle, dayMonth, STATE_BADGE } from '@/features/events/visual';

const TAB_LABEL: Record<EventTab, string> = { upcoming: 'Предстоящие', past: 'Прошедшие', drafts: 'Черновики' };

const entryText = (e: OrgEvent) =>
  e.entry === 'free' ? 'Вход свободный' : `${e.entry === 'paid' ? 'Вход' : 'Депозит'} ${e.entryPrice ? formatRub(e.entryPrice) : ''}`;

/** Выбор: id события, 'new' или null (на десктопе тогда открыто первое из списка) */
type Selection = string | 'new' | null;

export function EventsPage() {
  const desktop = useIsDesktop();
  const [tab, setTab] = useState<EventTab>('upcoming');
  const [selected, setSelected] = useState<Selection>(null);
  const { data, isPending, isError } = useEvents(tab);
  const items = data?.items ?? [];

  const current = selected === 'new' ? null : (items.find((e) => e.id === selected) ?? (desktop && selected === null ? (items[0] ?? null) : null));
  const editorOpen = selected === 'new' || current !== null;

  const form = editorOpen && (
    <EventForm
      key={current?.id ?? 'new'}
      event={current}
      push={data?.push ?? null}
      onDone={(saved) => {
        if (saved && saved.state !== 'draft' && tab === 'drafts') setTab('upcoming');
        if (saved?.state === 'draft' && tab !== 'drafts') setTab('drafts');
        setSelected(desktop && saved ? saved.id : null);
      }}
    />
  );

  return (
    <>
      <PageHeader
        title="События"
        actions={
          <Button onClick={() => setSelected('new')}>
            <Icon name="plus" size={18} />
            Новое событие
          </Button>
        }
      />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="События">
        {EVENT_TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => (setTab(t), setSelected(null))}
            className={cn(
              'h-[38px] shrink-0 cursor-pointer rounded-[19px] border px-3.5 text-[13px] font-bold whitespace-nowrap',
              tab === t ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2',
            )}
          >
            {TAB_LABEL[t]} <span className="opacity-60">{data?.tabs[t] ?? ''}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        {isPending ? (
          <p className="m-0 py-8 text-center text-sm text-muted">Загружаем…</p>
        ) : isError ? (
          <p className="m-0 py-8 text-center text-sm text-muted">Не удалось загрузить события</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[18px] border border-dashed border-line px-5 py-10 text-center">
            <span className="text-sm text-muted">
              {tab === 'upcoming' ? 'Нет запланированных событий — гости любят афишу' : tab === 'past' ? 'Прошедших событий пока нет' : 'Черновиков нет'}
            </span>
            {tab !== 'past' && (
              <Button variant="ghost" onClick={() => setSelected('new')}>
                Создать событие
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 md:gap-4 lg:flex lg:flex-col lg:gap-3">
            {items.map((e) => (
              <EventCard key={e.id} e={e} selected={desktop && current?.id === e.id} onClick={() => setSelected(e.id)} />
            ))}
          </div>
        )}

        {desktop && editorOpen && (
          <aside className="sticky top-6 flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-5">
            <h2 className="m-0 font-display text-[17px] font-medium">{current ? 'Редактирование' : 'Новое событие'}</h2>
            {form}
          </aside>
        )}
      </div>

      <div className="sticky bottom-4 md:hidden">
        <Button size="lg" block className="shadow-[0_10px_30px_rgb(0_0_0/0.35)]" onClick={() => setSelected('new')}>
          <Icon name="plus" size={18} />
          Новое событие
        </Button>
      </div>

      {!desktop && editorOpen && (
        <Sheet title={current ? current.title : 'Новое событие'} onClose={() => setSelected(null)}>
          {form}
        </Sheet>
      )}
    </>
  );
}

function EventCard({ e, selected, onClick }: { e: OrgEvent; selected: boolean; onClick: () => void }) {
  const { day, mon } = dayMonth(e.date);
  const faded = e.state === 'past' || e.state === 'cancelled';
  const going = e.state === 'past' ? `${e.going} собирались` : `${e.going} пойдут`;
  const meta = e.state === 'past' && e.attended !== null ? `Пришли ${e.attended} по отметкам` : `${e.views} просмотров`;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-[18px] bg-panel text-left lg:flex-row lg:items-center lg:gap-4 lg:p-2.5',
        selected ? 'border-[1.5px] border-acc-ink shadow-[0_0_0_4px_var(--acc-soft)]' : 'border border-line hover:border-ghost',
        faded && 'opacity-80',
      )}
    >
      <span className={cn('relative aspect-video w-full shrink-0 overflow-hidden bg-cover bg-center lg:w-[200px] lg:rounded-xl', faded && 'grayscale-[.6]')} style={coverStyle(e.coverUrl, e.id)}>
        <span className="absolute top-2.5 left-2.5 flex w-[46px] flex-col items-center gap-0.5 rounded-xl bg-panel py-1.5 font-display text-text">
          <b className="text-lg leading-none">{day}</b>
          <span className="text-[11px] font-bold">{mon}</span>
        </span>
        {(e.state === 'live' || e.state === 'cancelled' || e.state === 'draft') && (
          <span className="absolute top-2.5 right-2.5">
            <Badge tone={STATE_BADGE[e.state][1]} className="bg-panel">
              {STATE_BADGE[e.state][0]}
            </Badge>
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 px-4 pt-3.5 pb-4 lg:px-0 lg:py-1 lg:pr-2">
        <span className="font-display text-base leading-[1.25] font-bold md:text-[17px]">{e.title}</span>
        <span className="text-[13px] text-muted">
          {e.start} – {e.end} · {entryText(e)}
        </span>
        {e.state !== 'draft' && (
          <span className="mt-1 flex flex-wrap items-center gap-2.5">
            <span className={cn('rounded-[9px] px-2.5 py-[5px] text-xs font-extrabold', faded ? 'bg-panel-2 text-muted' : 'bg-acc text-on-acc')}>{going}</span>
            <span className="text-xs text-muted">{meta}</span>
          </span>
        )}
      </span>
    </button>
  );
}
