import { useState, type FormEvent } from 'react';
import { Badge, Button, Field, Segmented, Toggle, cn, useToast } from '@shot/ui';
import { EVENT_ENTRIES, EVENT_ENTRY_LABEL, EVENT_LIMITS, type EventEntry, type OrgEvent, type OrgEventList } from '@shot/shared';
import { Icon } from '@/components/Icon';
import { ApiError } from '@/lib/api';
import { pickFile, uploadImage } from '@/lib/upload';
import { useEventMutations } from './api';
import { coverStyle, STATE_BADGE } from './visual';

const toRub = (k: number | null) => (k ? String(k / 100) : '');
const parseRub = (s: string) => Math.round(Number(s.replace(/\s/g, '').replace(',', '.')) * 100);
const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD в поясе браузера
/** Узкие поля времени: меньше отступы, чтобы время с иконкой часов помещалось */
const timeFix = 'min-w-0 px-2 [&::-webkit-calendar-picker-indicator]:ml-0.5';
const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');

/** Редактор события; event = null — новое */
export function EventForm({ event, push, onDone }: { event: OrgEvent | null; push: OrgEventList['push']; onDone: (e: OrgEvent | null) => void }) {
  const toast = useToast();
  const { save, cancel, remove } = useEventMutations();
  const [title, setTitle] = useState(event?.title ?? '');
  const [date, setDate] = useState(event?.date ?? today());
  const [start, setStart] = useState(event?.start ?? '22:00');
  const [end, setEnd] = useState(event?.end ?? '04:00');
  const [entry, setEntry] = useState<EventEntry>(event?.entry ?? 'free');
  const [price, setPrice] = useState(toRub(event?.entryPrice ?? null));
  const [description, setDescription] = useState(event?.description ?? '');
  const [pushOn, setPushOn] = useState(event?.pushToFollowers ?? false);
  const [cover, setCover] = useState<{ key: string | null; url: string | null } | undefined>();
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const readOnly = event?.state === 'cancelled' || event?.state === 'past';
  const isDraft = !event || event.state === 'draft';
  const coverUrl = cover ? cover.url : (event?.coverUrl ?? null);
  const pushLeft = push ? push.limit - push.used : 0;

  const submit = (publish: boolean) => (e?: FormEvent) => {
    e?.preventDefault();
    save.mutate(
      {
        id: event?.id,
        title,
        description: description || null,
        date,
        start,
        end,
        entry,
        entryPrice: entry === 'free' ? null : parseRub(price),
        pushToFollowers: pushOn,
        ...(cover !== undefined && { coverKey: cover.key }),
        publish,
      },
      {
        onSuccess: (saved) => {
          toast.success(saved.state === 'draft' ? 'Черновик сохранён' : isDraft ? 'Событие опубликовано' : 'Сохранено', saved.state === 'draft' ? 'Гости его пока не видят' : undefined);
          onDone(saved);
        },
        onError: (err) => toast.error(errorText(err)),
      },
    );
  };

  const uploadCover = async () => {
    const file = await pickFile();
    if (!file) return;
    setUploading(true);
    try {
      const t = await uploadImage('event', file);
      setCover({ key: t.key, url: t.publicUrl });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setUploading(false);
    }
  };

  const danger = () => {
    if (!event) return;
    if (!confirm) return setConfirm(true);
    const opts = { onSuccess: () => (toast.success(isDraft ? 'Черновик удалён' : 'Событие отменено'), onDone(null)), onError: (err: unknown) => toast.error(errorText(err)) };
    if (isDraft) remove.mutate(event.id, opts);
    else cancel.mutate(event.id, opts);
  };

  const control = 'h-12 w-full rounded-xl border border-line bg-input px-3 text-[15px] font-medium text-text outline-none focus:border-acc-ink focus:ring-4 focus:ring-acc-soft disabled:opacity-60';

  return (
    <form onSubmit={submit(!isDraft)} className="flex flex-col gap-3.5" noValidate>
      {event && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-muted">
            {event.going} пойдут · {event.views} просмотров
          </span>
          <Badge tone={STATE_BADGE[event.state][1]}>{STATE_BADGE[event.state][0]}</Badge>
        </div>
      )}
      <div className="relative aspect-video overflow-hidden rounded-[14px] bg-cover bg-center" style={coverStyle(coverUrl, event?.id ?? 'new')}>
        <span className="absolute bottom-2.5 left-2.5 rounded-[7px] bg-black/45 px-[7px] py-[3px] text-[11px] font-extrabold text-white">16:9</span>
        {!readOnly && (
          <button
            type="button"
            onClick={() => void uploadCover()}
            disabled={uploading}
            className="absolute right-2.5 bottom-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-[9px] bg-black/50 px-2.5 py-1.5 text-xs font-bold text-white"
          >
            <Icon name="camera" size={14} />
            {uploading ? 'Загружаем…' : coverUrl ? 'Заменить обложку' : 'Добавить обложку'}
          </button>
        )}
      </div>

      <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
        <Field label="Название" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={EVENT_LIMITS.title} placeholder="Ночной джаз-сет" />
        <div className="grid grid-cols-2 gap-2.5">
          <label className="col-span-2 flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-bold">Дата</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={control} />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-bold">Начало</span>
            <input type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} className={cn(control, timeFix)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-bold">Конец</span>
            <input type="time" step={900} value={end} onChange={(e) => setEnd(e.target.value)} className={cn(control, timeFix)} />
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Вход</span>
          <Segmented label="Вход" value={entry} onChange={setEntry} block options={EVENT_ENTRIES.map((v) => ({ value: v, label: EVENT_ENTRY_LABEL[v] }))} />
          {entry !== 'free' && (
            <Field
              label={entry === 'paid' ? 'Стоимость входа' : 'Депозит'}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ''))}
              trailing={<span className="text-muted">₽</span>}
              hint={entry === 'paid' ? 'Оплата на входе, не через приложение' : 'Списывается в счёт заказа'}
            />
          )}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-bold">Описание</span>
            <span className="text-xs text-muted">
              {description.length} / {EVENT_LIMITS.description}
            </span>
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={EVENT_LIMITS.description}
            rows={4}
            className="w-full resize-none rounded-xl border border-line bg-input px-3.5 py-3 text-sm leading-[1.5] text-text outline-none focus:border-acc-ink focus:ring-4 focus:ring-acc-soft"
          />
          <span className="text-xs text-muted">В карточке видны первые 3 строки, дальше — «Читать полностью».</span>
        </label>
        <div className={cn('flex items-center justify-between gap-3 rounded-xl px-3.5 py-3', push ? 'bg-acc-soft' : 'border border-line bg-input')}>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-bold">Пуш подписчикам ✦ Pro</span>
            <span className="text-xs text-muted">
              {push
                ? `Осталось ${pushLeft} из ${push.limit} в этом месяце · уйдёт за ${EVENT_LIMITS.pushHoursBefore} часа до начала`
                : 'Доступно в тарифе Shot Pro'}
            </span>
          </span>
          <Toggle checked={pushOn} onChange={setPushOn} label="Пуш подписчикам" disabled={!push || (!pushOn && pushLeft <= 0)} />
        </div>
      </fieldset>

      {!readOnly && (
        <div className="flex flex-wrap gap-2.5">
          {isDraft ? (
            <>
              <Button type="button" className="flex-1" onClick={() => submit(true)()} disabled={save.isPending || title.trim().length < 2}>
                Опубликовать
              </Button>
              <Button type="button" variant="ghost" onClick={() => submit(false)()} disabled={save.isPending || title.trim().length < 2}>
                В черновик
              </Button>
            </>
          ) : (
            <Button type="submit" className="flex-1" disabled={save.isPending || title.trim().length < 2}>
              {save.isPending ? 'Сохраняем…' : 'Сохранить'}
            </Button>
          )}
          {event && (
            <Button type="button" variant={confirm ? 'danger' : 'ghost'} onClick={danger} onBlur={() => setConfirm(false)}>
              {confirm ? (isDraft ? 'Точно удалить?' : 'Точно отменить?') : isDraft ? 'Удалить' : 'Отменить событие'}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
