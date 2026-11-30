import { useState, type FormEvent } from 'react';
import { Button, Field, Toggle, cn, useToast } from '@shot/ui';
import {
  isAlcoholCategory,
  MENU_CATEGORIES,
  MENU_CATEGORY_LABEL,
  MENU_LIMITS,
  type MenuCategory,
  type OrgMenuItem,
} from '@shot/shared';
import { Icon } from '@/components/Icon';
import { ApiError } from '@/lib/api';
import { useMenuMutations } from './api';
import { MenuThumb } from './visual';

const toRub = (kopecks: number) => String(kopecks / 100).replace('.', ',');
const parseRub = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

/** Форма позиции: правка существующей или создание (item = null) */
export function MenuItemForm({ item, onSaved, onDeleted }: { item: OrgMenuItem | null; onSaved: (item: OrgMenuItem) => void; onDeleted: () => void }) {
  const toast = useToast();
  const { create, update, remove } = useMenuMutations();
  const [title, setTitle] = useState(item?.title ?? '');
  const [price, setPrice] = useState(item ? toRub(item.price) : '');
  const [volume, setVolume] = useState(item?.volume ?? '');
  const [category, setCategory] = useState<MenuCategory>(item?.category ?? 'cocktail');
  const [description, setDescription] = useState(item?.description ?? '');
  const [available, setAvailable] = useState(item?.available ?? true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const kopecks = parseRub(price);
  const priceError = price && (Number.isNaN(kopecks) || kopecks < 100) ? 'Укажите цену в рублях' : undefined;
  const busy = create.isPending || update.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { title, category, price: kopecks, volume, description, available };
    const onError = (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Не удалось сохранить');
    if (item) {
      update.mutate({ id: item.id, ...input }, { onSuccess: (saved) => (toast.success('Сохранено'), onSaved(saved)), onError });
    } else {
      create.mutate(input, { onSuccess: (saved) => (toast.success('Позиция добавлена'), onSaved(saved)), onError });
    }
  };

  const del = () => {
    if (!item) return;
    if (!confirmDelete) return setConfirmDelete(true);
    remove.mutate(item.id, {
      onSuccess: () => (toast.success('Позиция удалена'), onDeleted()),
      onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Не удалось удалить'),
    });
  };

  const control = 'w-full rounded-xl border border-line bg-input px-3.5 text-[15px] font-medium text-text outline-none focus:border-acc-ink focus:ring-4 focus:ring-acc-soft';

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5" noValidate>
      <MenuThumb category={category} off={!available} size="lg" />
      <Field label="Название" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MENU_LIMITS.title} placeholder="Негрони" required />
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Цена"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(/[^\d.,\s]/g, ''))}
          trailing={<span className="text-muted">₽</span>}
          error={priceError}
          placeholder="650"
          required
        />
        <Field label="Объём" value={volume} onChange={(e) => setVolume(e.target.value)} maxLength={MENU_LIMITS.volume} placeholder="120 мл" />
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Категория</span>
        <span className="relative">
          <select value={category} onChange={(e) => setCategory(e.target.value as MenuCategory)} className={cn(control, 'h-12 cursor-pointer appearance-none pr-10')}>
            {MENU_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {MENU_CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
          <Icon name="caret" size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 opacity-60" />
        </span>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Описание для гостя</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={MENU_LIMITS.description}
          rows={3}
          placeholder="Состав и вкус — гость увидит это в приложении"
          className={cn(control, 'resize-none py-3 text-sm leading-[1.45]')}
        />
      </label>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-input px-3.5 py-3">
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-bold">Можно подарить</span>
          <span className="text-xs text-muted">Гости смогут подарить её в приложении</span>
        </span>
        <Toggle checked={available} onChange={setAvailable} label="Можно подарить" />
      </div>
      {isAlcoholCategory(category) && <span className="text-xs font-semibold text-muted">18+ · алкоголь — только гостям с подтверждённым возрастом</span>}
      <div className="mt-1 flex gap-2.5">
        <Button type="submit" className="flex-1" disabled={busy || !title.trim() || !price || Boolean(priceError)}>
          {busy ? 'Сохраняем…' : item ? 'Сохранить' : 'Добавить'}
        </Button>
        {item && (
          <Button type="button" variant={confirmDelete ? 'danger' : 'ghost'} onClick={del} onBlur={() => setConfirmDelete(false)} disabled={remove.isPending}>
            {confirmDelete ? 'Точно удалить?' : 'Удалить'}
          </Button>
        )}
      </div>
    </form>
  );
}
