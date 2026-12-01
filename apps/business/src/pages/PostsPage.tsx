import { useState, type ReactNode } from 'react';
import { Button, cn } from '@shot/ui';
import { POST_FILTERS, type OrgPostTile, type PostFilter } from '@shot/shared';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { PageHeader } from '@/layout/PageHeader';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { fmtTime, fmtWhen } from '@/features/gifts/format';
import { usePost, usePosts, useStories } from '@/features/posts/api';
import { ROLE_INFO, initials } from '@/features/staff/shared';

const FILTER_LABEL: Record<PostFilter, string> = { all: 'Все', photo: 'Фото', video: 'Видео' };
const GRADIENTS = [
  ['#7A3CFF', '#1A1020'],
  ['#FF6A2B', '#2B1030'],
  ['#36C5F0', '#101830'],
  ['#E0407B', '#1A1020'],
  ['#D4FF3A', '#1F3A10'],
  ['#FF9A2B', '#3A1A10'],
];

const seedOf = (id: string) => [...id].reduce((h, c) => h + c.charCodeAt(0), 0);
const fallback = (id: string) => {
  const i = seedOf(id);
  const [a, b] = GRADIENTS[i % GRADIENTS.length]!;
  return `radial-gradient(circle at ${25 + (i * 17) % 50}% ${30 + (i * 11) % 40}%, ${a} 0, transparent 60%), ${b}`;
};

/** 4200 → «4,2 тыс» */
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',').replace(',0', '')} тыс` : String(n));
const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const hoursLeft = (iso: string) => `ещё ${Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 3600_000))} ч`;
const when = (iso: string) => (fmtWhen(iso) === fmtTime(iso) ? `сегодня, ${fmtTime(iso)}` : `${fmtWhen(iso)}, ${fmtTime(iso)}`);

/** Картинка поверх градиента: если файла нет, остаётся градиент */
function Media({ id, url, className, children }: { id: string; url: string | null; className?: string; children?: ReactNode }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cn('relative block overflow-hidden', className)} style={{ background: fallback(id) }}>
      {url && !broken && <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover" />}
      {children}
    </span>
  );
}

const Eye = () => <Icon name="eye" size={13} />;
const Heart = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20s-7-4.4-9.2-9A5 5 0 0112 6a5 5 0 019.2 5c-2.2 4.6-9.2 9-9.2 9z" />
  </svg>
);
const Play = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5l11 7-11 7z" />
  </svg>
);

export function PostsPage() {
  const desktop = useIsDesktop();
  const [filter, setFilter] = useState<PostFilter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const stories = useStories().data ?? [];
  const list = usePosts(filter);
  const first = list.data?.pages[0];
  const tiles = list.data?.pages.flatMap((p) => p.page.items) ?? [];
  const currentId = selected ?? (desktop ? (tiles[0]?.id ?? null) : null);

  return (
    <>
      <PageHeader title="Публикации" />

      <div className="flex items-center gap-3 rounded-[14px] bg-acc-soft px-4 py-3.5 text-sm leading-[1.45]">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
          <rect x="6" y="2.5" width="12" height="19" rx="3" />
          <path d="M11 18.5h2" />
        </svg>
        <span className="min-w-0 flex-1">Публикации и сторис выкладывает команда из мобильного приложения Shot (режим заведения). Здесь — просмотр и статистика.</span>
      </div>

      <section className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-panel p-3.5 md:p-[18px]">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Сторис сейчас</h2>
          <span className="text-xs text-muted">Живут 24 часа</span>
        </div>
        {stories.length ? (
          <div className="flex gap-3.5 overflow-x-auto pb-0.5">
            {stories.map((s) => (
              <div key={s.id} className="flex w-[84px] shrink-0 flex-col items-center gap-1.5">
                <span className="size-[72px] rounded-full bg-[linear-gradient(135deg,var(--acc),#FF6A2B)] p-[3px]">
                  <Media id={s.id} url={s.previewUrl} className="size-full rounded-full border-[3px] border-panel" />
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold">
                  <Eye />
                  {compact(s.views)}
                </span>
                <span className="text-xs text-muted">{hoursLeft(s.expiresAt)}</span>
              </div>
            ))}
          </div>
        ) : (
          <span className="text-sm text-muted">Сейчас сторис нет — их выкладывают из приложения, и они видны гостям сутки.</span>
        )}
      </section>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section className="flex min-w-0 flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {POST_FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => (setFilter(f), setSelected(null))}
                className={cn('h-9 cursor-pointer rounded-[18px] border px-3.5 text-[13px] font-bold', filter === f ? 'border-text bg-text text-bg' : 'border-line bg-panel text-text hover:bg-panel-2')}
              >
                {FILTER_LABEL[f]} <span className="opacity-60">{first?.counts[f] ?? ''}</span>
              </button>
            ))}
            <span className="flex-1" />
            {first && (
              <span className="hidden text-[13px] text-muted md:inline">
                За 30 дней: {compact(first.last30d.views)} просмотров · {compact(first.last30d.likes)} лайков
              </span>
            )}
          </div>

          {list.isPending ? (
            <p className="m-0 py-8 text-center text-sm text-muted">Загружаем…</p>
          ) : tiles.length === 0 ? (
            <p className="m-0 rounded-[18px] border border-dashed border-line py-10 text-center text-sm text-muted">Публикаций пока нет</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3">
              {tiles.map((p) => (
                <Tile key={p.id} p={p} active={desktop && p.id === currentId} onClick={() => setSelected(p.id)} />
              ))}
            </div>
          )}

          {list.hasNextPage && (
            <Button variant="ghost" block disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {list.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
            </Button>
          )}
        </section>

        {desktop && currentId && (
          <aside className="sticky top-6 flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-[18px]">
            <PostDetail id={currentId} />
          </aside>
        )}
      </div>

      {!desktop && selected && (
        <Sheet title="Публикация" onClose={() => setSelected(null)}>
          <div className="flex flex-col gap-3.5">
            <PostDetail id={selected} />
          </div>
        </Sheet>
      )}
    </>
  );
}

function Tile({ p, active, onClick }: { p: OrgPostTile; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={p.caption ?? 'Публикация'}
      className={cn('relative aspect-[4/5] cursor-pointer overflow-hidden rounded-[14px] p-0', active && 'outline-[3px] outline-offset-2 outline-acc-ink outline-solid')}
    >
      <Media id={p.id} url={p.previewUrl} className="absolute inset-0" />
      {p.mediaType === 'video' && (
        <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/50 px-[7px] py-1 text-[11px] font-extrabold text-white">
          <Play size={12} />
          {p.durationSec ? duration(p.durationSec) : ''}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 flex gap-3 bg-[linear-gradient(transparent,rgb(0_0_0/0.6))] px-2.5 pt-6 pb-[9px] text-xs font-bold text-white">
        <span className="inline-flex items-center gap-1">
          <Eye />
          {compact(p.views)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Heart />
          {compact(p.likes)}
        </span>
      </span>
    </button>
  );
}

function PostDetail({ id }: { id: string }) {
  const { data: p, isPending } = usePost(id);
  if (isPending || !p) return <p className="m-0 py-8 text-center text-sm text-muted">Загружаем…</p>;
  const stat = 'flex flex-col gap-0.5 rounded-xl border border-line bg-input px-3 py-2.5';
  return (
    <>
      {p.mediaType === 'video' && p.mediaUrl ? (
        <video src={p.mediaUrl} poster={p.previewUrl ?? undefined} controls playsInline className="aspect-[4/5] w-full rounded-[14px] bg-black object-cover" />
      ) : (
        <Media id={p.id} url={p.mediaUrl} className="flex aspect-[4/5] items-center justify-center rounded-[14px]">
          {p.mediaType === 'video' && (
            <span className="relative flex size-[60px] items-center justify-center rounded-full bg-black/45 text-white">
              <Play size={26} />
            </span>
          )}
        </Media>
      )}
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-full bg-panel-2 text-xs font-extrabold">{initials(p.author.name)}</span>
        <span className="flex flex-col gap-0.5">
          <b className="text-sm">
            {p.author.name.split(' ')[0]}
            {p.author.role && ` · ${ROLE_INFO[p.author.role].label.toLowerCase()}`}
          </b>
          <span className="text-xs text-muted">{when(p.createdAt)}</span>
        </span>
      </div>
      {p.caption && <p className="m-0 text-sm leading-[1.5]">{p.caption}</p>}
      <div className="grid grid-cols-2 gap-2">
        <span className={stat}>
          <b className="font-display text-base">{compact(p.views)}</b>
          <span className="text-xs text-muted">просмотров</span>
        </span>
        <span className={stat}>
          <b className="font-display text-base">{compact(p.likes)}</b>
          <span className="text-xs text-muted">лайков</span>
        </span>
        <span className={stat}>
          <b className="font-display text-base">{p.commentsTotal}</b>
          <span className="text-xs text-muted">комментариев</span>
        </span>
        <span className={stat}>
          <b className="font-display text-base text-acc-ink">{p.visitsAfter}</b>
          <span className="text-xs text-muted">пришли после просмотра</span>
        </span>
      </div>
      {p.comments.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <span className="text-[13px] font-bold">Комментарии</span>
          {p.comments.map((c) => (
            <span key={c.id} className="text-[13px] leading-[1.45]">
              <b>{c.author}</b> {c.text}
            </span>
          ))}
        </div>
      )}
      <span className="text-xs leading-[1.4] text-muted">Изменить или удалить публикацию можно в приложении.</span>
    </>
  );
}
