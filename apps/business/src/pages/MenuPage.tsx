import { useMemo, useState } from 'react';
import { Badge, Button, Toggle, cn, useToast } from '@shot/ui';
import { formatRub, MENU_CATEGORIES, MENU_CATEGORY_LABEL, type MenuCategory, type OrgMenuItem } from '@shot/shared';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError } from '@/lib/api';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useMenu, useMenuMutations } from '@/features/menu/api';
import { MenuItemForm } from '@/features/menu/MenuItemForm';
import { MenuThumb } from '@/features/menu/visual';

type Cat = 'all' | MenuCategory;
/** null — ничего не открыто, 'new' — новая позиция */
type Selection = string | 'new' | null;

export function MenuPage() {
  const toast = useToast();
  const desktop = useIsDesktop();
  const { data, isPending, isError } = useMenu();
  const { update } = useMenuMutations();
  const [cat, setCat] = useState<Cat>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Selection>(null);

  const items = data?.items ?? [];
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => (cat === 'all' || i.category === cat) && (!q || i.title.toLowerCase().includes(q)));
  }, [items, cat, search]);

  // на десктопе редактор всегда открыт: по умолчанию — первая позиция
  const current: OrgMenuItem | null =
    selected === 'new' ? null : (items.find((i) => i.id === selected) ?? (desktop ? (visible[0] ?? null) : null));
  const editorOpen = selected === 'new' || current !== null;

  const toggle = (item: OrgMenuItem, available: boolean) =>
    update.mutate(
      { id: item.id, available },
      { onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Не удалось изменить позицию') },
    );

  const editor = editorOpen && (
    <MenuItemForm
      key={current?.id ?? 'new'}
      item={current}
      onSaved={(saved) => setSelected(desktop ? saved.id : null)}
      onDeleted={() => setSelected(null)}
    />
  );

  const count = (c: Cat) => items.filter((i) => c === 'all' || i.category === c).length;

  return (
    <>
      <PageHeader
        title="Меню"
        actions={
          <Button onClick={() => setSelected('new')}>
            <Icon name="plus" size={18} />
            Добавить позицию
          </Button>
        }
      />

      <div className="grid grid-cols-3 gap-2 md:gap-4">
        <Stat value={data ? String(items.length) : '—'} label="позиций в меню" />
        <Stat value={data ? String(items.filter((i) => i.available).length) : '—'} label="можно подарить" accent />
        <Stat value={data?.avgGift ? formatRub(data.avgGift) : '—'} label="средний подарок" />
      </div>

      <div className="flex gap-2.5 rounded-[14px] border border-warn/25 bg-warn-bg px-3.5 py-3 text-[13px] leading-[1.45]">
        <Icon name="info" className="mt-px shrink-0" />
        <span>Гость платит картой в момент подарка — цена фиксируется. Если поменять цену или выключить позицию, уже купленные угощения всё равно нужно выдать.</span>
      </div>

      <div className="-mx-4 flex items-center gap-3 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        <div role="tablist" aria-label="Категории" className="flex min-w-0 flex-1 gap-2 md:flex-wrap">
          {(['all', ...MENU_CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={cat === c}
              onClick={() => setCat(c)}
              className={cn(
                'inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[19px] border px-3.5 text-[13px] font-bold whitespace-nowrap',
                cat === c ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2',
              )}
            >
              {c === 'all' ? 'Все' : MENU_CATEGORY_LABEL[c]} <span className="text-xs opacity-60">{count(c)}</span>
            </button>
          ))}
        </div>
        <label className="hidden h-[46px] w-[220px] items-center gap-2 rounded-xl border border-line bg-panel px-3.5 text-muted focus-within:border-acc-ink md:flex lg:w-[260px]">
          <Icon name="search" size={18} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по меню"
            aria-label="Поиск по меню"
            className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-text outline-none placeholder:text-muted"
          />
        </label>
      </div>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section className="min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel">
          {isPending ? (
            <p className="m-0 py-8 text-center text-sm text-muted">Загружаем…</p>
          ) : isError ? (
            <p className="m-0 py-8 text-center text-sm text-muted">Не удалось загрузить меню</p>
          ) : visible.length === 0 ? (
            <p className="m-0 py-8 text-center text-sm text-muted">{items.length ? 'Ничего не нашли' : 'Меню пустое — добавьте первую позицию'}</p>
          ) : (
            <MenuTable items={visible} currentId={desktop ? current?.id : undefined} onSelect={setSelected} onToggle={toggle} />
          )}
        </section>

        {desktop && editorOpen && (
          <aside className="sticky top-8 flex flex-col gap-3.5 rounded-[18px] border border-line bg-panel p-5">
            <div className="flex items-center justify-between">
              <h2 className="m-0 font-display text-[17px] font-medium">{current ? 'Позиция' : 'Новая позиция'}</h2>
              {current && <Badge tone={current.available ? 'ok' : 'muted'}>{current.available ? 'В подарках' : 'Скрыта'}</Badge>}
            </div>
            {editor}
          </aside>
        )}
      </div>

      <div className="sticky bottom-4 md:hidden">
        <Button size="lg" block className="shadow-[0_10px_30px_rgb(0_0_0/0.35)]" onClick={() => setSelected('new')}>
          <Icon name="plus" size={18} />
          Добавить позицию
        </Button>
      </div>

      {!desktop && editorOpen && (
        <Sheet title={current ? current.title : 'Новая позиция'} onClose={() => setSelected(null)}>
          {editor}
        </Sheet>
      )}
    </>
  );
}

function Stat({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-[18px] border border-line bg-panel p-3 md:px-[18px] md:py-4">
      <span className={cn('font-display text-lg font-bold md:text-2xl', accent && 'text-acc-ink')}>{value}</span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  );
}

function MenuTable({
  items,
  currentId,
  onSelect,
  onToggle,
}: {
  items: OrgMenuItem[];
  currentId?: string;
  onSelect: (id: string) => void;
  onToggle: (item: OrgMenuItem, available: boolean) => void;
}) {
  const th = 'border-b border-line px-[18px] py-3 text-left text-xs font-bold text-muted whitespace-nowrap';
  const td = 'border-b border-line px-[18px] py-2.5';
  const meta = (i: OrgMenuItem) => [i.volume, !i.available && 'скрыто из подарков'].filter(Boolean).join(' · ');

  return (
    <>
      <table className="hidden w-full border-collapse text-sm md:table">
        <thead>
          <tr>
            <th className={th}>Позиция</th>
            <th className={cn(th, 'hidden lg:table-cell')}>Категория</th>
            <th className={cn(th, 'text-right')}>Цена</th>
            <th className={cn(th, 'text-right')}>Подарено · 30 дн</th>
            <th className={cn(th, 'text-center')}>Можно подарить</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr
              key={i.id}
              onClick={() => onSelect(i.id)}
              className={cn('cursor-pointer hover:bg-panel-2', i.id === currentId && 'bg-acc-soft shadow-[inset_3px_0_0_var(--acc-ink)] hover:bg-acc-soft')}
            >
              <td className={td}>
                <span className="flex items-center gap-3">
                  <MenuThumb category={i.category} off={!i.available} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className={cn('font-bold', !i.available && 'text-muted')}>{i.title}</span>
                    {meta(i) && <span className="text-xs text-muted">{meta(i)}</span>}
                  </span>
                </span>
              </td>
              <td className={cn(td, 'hidden text-muted lg:table-cell')}>{MENU_CATEGORY_LABEL[i.category]}</td>
              <td className={cn(td, 'text-right font-bold whitespace-nowrap tabular-nums')}>{formatRub(i.price)}</td>
              <td className={cn(td, 'text-right font-bold tabular-nums')}>{i.gifted30d}</td>
              <td className={cn(td, 'text-center')} onClick={(e) => e.stopPropagation()}>
                <span className="inline-flex">
                  <Toggle checked={i.available} onChange={(v) => onToggle(i, v)} label={`Можно подарить: ${i.title}`} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col md:hidden">
        {items.map((i) => (
          <div key={i.id} className="flex items-center gap-3 border-t border-line px-3.5 py-3 first:border-t-0">
            <button type="button" onClick={() => onSelect(i.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
              <MenuThumb category={i.category} off={!i.available} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className={cn('text-sm font-bold', !i.available && 'text-muted')}>{i.title}</span>
                <span className="text-xs text-muted">{[formatRub(i.price), meta(i)].filter(Boolean).join(' · ')}</span>
                <span className="text-xs text-muted">Подарено за 30 дн: {i.gifted30d}</span>
              </span>
            </button>
            <Toggle checked={i.available} onChange={(v) => onToggle(i, v)} label={`Можно подарить: ${i.title}`} />
          </div>
        ))}
      </div>
    </>
  );
}
