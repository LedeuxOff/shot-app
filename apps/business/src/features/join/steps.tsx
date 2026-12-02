import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Field, Toggle, cn, useToast } from '@shot/ui';
import {
  JOIN_MENU_MIN,
  MENU_CATEGORIES,
  MENU_CATEGORY_LABEL,
  VENUE_FORMATS,
  formatRub,
  type Application,
  type ApplicationData,
  type MenuCategory,
} from '@shot/shared';
import { Icon } from '@/components/Icon';
import { HoursEditor } from '@/components/HoursEditor';
import { geocode, mapsEnabled, reverseGeocode } from '@/components/MapPicker';

const MapPicker = lazy(() => import('@/components/MapPicker'));
import { ApiError } from '@/lib/api';
import { pickFile } from '@/lib/upload';
import { joinApi } from './api';
import { PhoneField } from '@/components/PhoneField';
import { usePlatformSettings } from '@/lib/settings';

type Set = (fn: (d: ApplicationData) => ApplicationData) => void;
const onlyDigits = (s: string, max: number) => s.replace(/\D/g, '').slice(0, max);
const control = 'h-12 w-full rounded-xl border border-line bg-input px-3 text-[15px] font-medium text-text outline-none focus:border-acc-ink focus:ring-4 focus:ring-acc-soft';

export function Title({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="m-0 font-display text-[22px] font-bold md:text-[28px]">{title}</h1>
      <span className="text-[13px] text-muted">{sub}</span>
    </div>
  );
}

const Grid2 = ({ children }: { children: ReactNode }) => <div className="grid gap-[18px] md:grid-cols-2 md:gap-4">{children}</div>;

export function CompanyStep({ d, set }: { d: ApplicationData; set: Set }) {
  const c = d.company;
  const up = (k: keyof ApplicationData['company'], v: string) => set((x) => ({ ...x, company: { ...x.company, [k]: v } }));
  return (
    <>
      <Title title="Компания" sub="Юрлицо или ИП, на которое заключаем договор и делаем выплаты." />
      <Grid2>
        <Field label="ИНН" inputMode="numeric" value={c.inn} onChange={(e) => up('inn', onlyDigits(e.target.value, 12))} placeholder="10 или 12 цифр" />
        <Field label="ОГРН или ОГРНИП" inputMode="numeric" value={c.ogrn} onChange={(e) => up('ogrn', onlyDigits(e.target.value, 15))} placeholder="13 или 15 цифр" />
      </Grid2>
      <Field label="Название юрлица или ИП" value={c.legalName} onChange={(e) => up('legalName', e.target.value)} placeholder="ООО «Полночь»" maxLength={200} />
      <Grid2>
        <Field label="Владелец — имя и фамилия" value={c.ownerName} onChange={(e) => up('ownerName', e.target.value)} maxLength={100} hint="Станет владельцем аккаунта заведения" />
        <Field label="Email для документов" type="email" value={c.email} onChange={(e) => up('email', e.target.value.trim())} maxLength={120} />
      </Grid2>
    </>
  );
}

export function VenueStep({ d, set, app, onUploaded }: { d: ApplicationData; set: Set; app: Application; onUploaded: (a: Application) => void }) {
  const toast = useToast();
  const [uploading, setUploading] = useState<'cover' | 'logo' | null>(null);
  const v = d.venue;
  const up = <K extends keyof ApplicationData['venue']>(k: K, val: ApplicationData['venue'][K]) => set((x) => ({ ...x, venue: { ...x.venue, [k]: val } }));
  const settings = usePlatformSettings();
  const hotFrom = v.capacity ? Math.ceil(v.capacity * settings.hotThreshold) : null;

  const upload = async (kind: 'cover' | 'logo') => {
    const file = await pickFile();
    if (!file) return;
    setUploading(kind);
    try {
      const t = await joinApi.upload(kind, file);
      const next = { ...d, venue: { ...d.venue, [kind === 'cover' ? 'coverKey' : 'logoKey']: t.key } };
      onUploaded(await joinApi.save(app.step, next));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Не удалось загрузить');
    } finally {
      setUploading(null);
    }
  };

  return (
    <>
      <Title title="Заведение" sub="Эти данные гости увидят в приложении. Всё можно поменять позже в профиле." />
      <Grid2>
        <Field label="Название" value={v.name} onChange={(e) => up('name', e.target.value)} maxLength={60} placeholder="Полночь" />
        <Field
          label="Вместимость, гостей"
          inputMode="numeric"
          value={v.capacity ? String(v.capacity) : ''}
          onChange={(e) => up('capacity', Number(onlyDigits(e.target.value, 4)) || null)}
          hint={hotFrom ? `От неё считаем заполненность. Метка HOT — от ${Math.round(settings.hotThreshold * 100)}% (${hotFrom} гостей).` : 'От неё считаем заполненность и метку HOT.'}
        />
      </Grid2>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Формат</span>
        <div className="flex flex-wrap gap-2">
          {VENUE_FORMATS.map((f) => {
            const on = v.formats.includes(f);
            return (
              <button
                key={f}
                type="button"
                aria-pressed={on}
                onClick={() => up('formats', on ? v.formats.filter((x) => x !== f) : [...v.formats, f])}
                className={cn('h-[38px] cursor-pointer rounded-[19px] border px-3.5 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2')}
              >
                {f}
              </button>
            );
          })}
        </div>
      </div>
      <AddressPicker
        address={v.address}
        location={v.location}
        onAddress={(a) => up('address', a)}
        onLocation={(l) => up('location', l)}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Часы работы</span>
        <HoursEditor value={v.hours} onChange={(h) => up('hours', h)} />
        <span className="text-xs text-muted">Если время закрытия меньше открытия — заведение работает после полуночи.</span>
      </div>
      <Grid2>
        <PhoneField label="Телефон для гостей" value={v.phone} onChange={(val) => up('phone', val)} />
        <Field label="Сайт или Telegram" value={v.link} onChange={(e) => up('link', e.target.value)} maxLength={120} placeholder="t.me/your_bar" />
      </Grid2>
      <Grid2>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Обложка</span>
          <button
            type="button"
            onClick={() => void upload('cover')}
            disabled={uploading !== null}
            className="relative aspect-video cursor-pointer overflow-hidden rounded-[14px] border-[1.5px] border-dashed border-line bg-input bg-cover bg-center"
            style={app.coverUrl ? { backgroundImage: `url(${app.coverUrl})`, borderStyle: 'solid' } : undefined}
          >
            {app.coverUrl ? (
              <span className="absolute right-2.5 bottom-2.5 rounded-[9px] bg-black/55 px-2.5 py-1.5 text-xs font-bold text-white">{uploading === 'cover' ? 'Загружаем…' : 'Заменить'}</span>
            ) : (
              <UploadHint busy={uploading === 'cover'} sub="16:9, от 1600×900" />
            )}
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold">Логотип</span>
          <button
            type="button"
            onClick={() => void upload('logo')}
            disabled={uploading !== null}
            className="aspect-square w-1/2 cursor-pointer self-start overflow-hidden rounded-[14px] border-[1.5px] border-dashed border-line bg-input bg-cover bg-center md:w-3/5"
            style={app.logoUrl ? { backgroundImage: `url(${app.logoUrl})`, borderStyle: 'solid' } : undefined}
          >
            {!app.logoUrl && <UploadHint busy={uploading === 'logo'} sub="квадрат, от 400×400" />}
          </button>
        </div>
      </Grid2>
    </>
  );
}

/** Адрес текстом + точка входа на карте. По адресу метка ставится сама, дальше её можно перетащить */
function AddressPicker({
  address,
  location,
  onAddress,
  onLocation,
}: {
  address: string;
  location: { lat: number; lng: number } | null;
  onAddress: (a: string) => void;
  onLocation: (l: { lat: number; lng: number } | null) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [noAddress, setNoAddress] = useState(false);
  const typed = useRef(false);

  // ищем точку через секунду после того, как адрес перестали менять
  useEffect(() => {
    if (!mapsEnabled || !typed.current || address.trim().length < 8) return;
    let alive = true;
    const t = window.setTimeout(() => {
      setSearching(true);
      geocode(address)
        .then((ll) => {
          if (!alive) return;
          setNotFound(!ll);
          if (ll) onLocation(ll);
        })
        .finally(() => alive && setSearching(false));
    }, 1000);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // onLocation пересоздаётся на каждый рендер — зависим только от адреса
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-bold">Адрес</span>
        <textarea
          value={address}
          onChange={(e) => ((typed.current = true), onAddress(e.target.value))}
          maxLength={300}
          rows={2}
          placeholder="Москва, ул. Покровка, 17, стр. 1"
          className="w-full resize-none rounded-xl border border-line bg-input px-3.5 py-3 text-[15px] leading-[1.45] font-medium text-text outline-none focus:border-acc-ink focus:ring-4 focus:ring-acc-soft"
        />
      </label>
      <Suspense fallback={<div className="h-[170px] rounded-[14px] border border-line bg-input md:h-[220px]" />}>
        <MapPicker
          value={location}
          onPick={(ll) => {
            onLocation(ll);
            setNotFound(false);
            // точку поставили на карте — подставляем адрес этого дома в поле
            void reverseGeocode(ll).then((addr) => {
              setNoAddress(!addr);
              if (!addr) return;
              typed.current = false; // чтобы адрес не искался обратно и не сдвинул метку
              onAddress(addr);
            });
          }}
        />
      </Suspense>
      <span className={cn('text-xs leading-[1.4]', notFound && !location ? 'text-warn' : 'text-muted')}>
        {searching
          ? 'Ищем адрес на карте…'
          : noAddress
            ? 'Не удалось определить адрес по точке — впишите его вручную'
          : notFound && !location
            ? 'Не нашли адрес на карте — поставьте метку вручную, кликнув по карте'
            : location
              ? 'Перетащите метку, если вход с другой стороны — по ней гости отмечаются «Я здесь»'
              : 'Введите адрес — метка появится сама, или кликните по карте'}
      </span>
    </div>
  );
}

function UploadHint({ busy, sub }: { busy: boolean; sub: string }) {
  return (
    <span className="flex size-full flex-col items-center justify-center gap-1 text-text">
      <Icon name="download" size={22} className="rotate-180" />
      <span className="text-[13px] font-bold">{busy ? 'Загружаем…' : 'Загрузить'}</span>
      <span className="text-xs text-muted">{sub}</span>
    </span>
  );
}

export function PayoutStep({ d, set }: { d: ApplicationData; set: Set }) {
  const p = d.payout;
  const settings = usePlatformSettings();
  const up = <K extends keyof ApplicationData['payout']>(k: K, v: ApplicationData['payout'][K]) => set((x) => ({ ...x, payout: { ...x.payout, [k]: v } }));
  return (
    <>
      <Title title="Выплаты" sub="Гость платит за угощение картой в приложении. Сумму за вычетом комиссии Shot переводим на этот счёт." />
      <Field label="Получатель" value={p.recipient} onChange={(e) => up('recipient', e.target.value)} maxLength={200} placeholder="ООО «Полночь»" hint="Как в банке — обычно совпадает с юрлицом" />
      <Grid2>
        <Field label="БИК банка" inputMode="numeric" value={p.bik} onChange={(e) => up('bik', onlyDigits(e.target.value, 9))} placeholder="9 цифр" />
        <Field label="Расчётный счёт" inputMode="numeric" value={p.account} onChange={(e) => up('account', onlyDigits(e.target.value, 20))} placeholder="20 цифр" />
      </Grid2>
      <div className="flex flex-col gap-1 rounded-xl border border-line bg-input px-3.5 py-3 text-[13px] leading-[1.45]">
        <b>Комиссия Shot</b>
        <span className="text-muted">
          {settings.commissionBasePercent}% с каждого угощения, {settings.commissionProPercent}% — с подпиской Shot Pro. Остальные заказы гости оплачивают у бара как обычно — с них комиссии нет.
        </span>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-[1.45]">
        <input type="checkbox" checked={p.offerAccepted} onChange={(e) => up('offerAccepted', e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--acc)]" />
        <span>
          Принимаю{' '}
          <a href="https://shot-app.ru/offer" target="_blank" rel="noreferrer" className="font-bold text-acc-ink">
            оферту для заведений
          </a>{' '}
          и подтверждаю, что могу действовать от имени компании
        </span>
      </label>
    </>
  );
}

export function MenuStep({ d, set }: { d: ApplicationData; set: Set }) {
  const items = d.menu.length ? d.menu : [{ title: '', price: 0, category: 'cocktail' as MenuCategory }];
  const write = (next: ApplicationData['menu']) => set((x) => ({ ...x, menu: next }));
  const up = (i: number, patch: Partial<ApplicationData['menu'][number]>) => write(items.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  return (
    <>
      <Title title="Меню для угощений" sub={`Что гости смогут подарить друг другу через приложение. Добавьте минимум ${JOIN_MENU_MIN} позиции — остальное позже в разделе «Меню».`} />
      <div className="flex flex-col gap-2.5">
        {items.map((m, i) => (
          <div key={i} className="grid grid-cols-[1fr_96px_auto] items-end gap-2 md:grid-cols-[1fr_120px_170px_auto]">
            <Field label={i === 0 ? 'Позиция' : ''} aria-label="Позиция" value={m.title} onChange={(e) => up(i, { title: e.target.value })} maxLength={80} placeholder="Негрони" />
            <Field
              label={i === 0 ? 'Цена' : ''}
              aria-label="Цена"
              inputMode="numeric"
              value={m.price ? String(m.price / 100) : ''}
              onChange={(e) => up(i, { price: Number(onlyDigits(e.target.value, 6)) * 100 })}
              trailing={<span className="text-muted">₽</span>}
            />
            <label className="hidden flex-col gap-1.5 md:flex">
              {i === 0 && <span className="text-[13px] font-bold">Категория</span>}
              <span className="relative">
                <select
                  value={m.category}
                  onChange={(e) => up(i, { category: e.target.value as MenuCategory })}
                  aria-label="Категория"
                  className={cn(control, 'cursor-pointer appearance-none px-3.5 pr-10')}
                >
                  {MENU_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {MENU_CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
                <Icon name="caret" size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 opacity-60" />
              </span>
            </label>
            <button
              type="button"
              aria-label="Убрать позицию"
              onClick={() => write(items.filter((_, j) => j !== i))}
              className="flex size-12 cursor-pointer items-center justify-center rounded-xl border border-line text-muted hover:text-text"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        ))}
      </div>
      {items.length < 30 && (
        <Button type="button" variant="ghost" className="self-start" onClick={() => write([...items, { title: '', price: 0, category: 'cocktail' }])}>
          <Icon name="plus" size={18} />
          Добавить позицию
        </Button>
      )}
    </>
  );
}

export function ReviewStep({ d }: { d: ApplicationData }) {
  const row = (l: string, v: ReactNode) => (
    <div className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0 md:flex-row md:gap-4">
      <span className="w-[160px] shrink-0 text-[13px] text-muted">{l}</span>
      <span className="min-w-0 text-sm font-semibold break-words">{v || '—'}</span>
    </div>
  );
  return (
    <>
      <Title title="Проверка" sub="Проверьте данные и отправьте заявку. Модерация занимает до одного рабочего дня — пришлём SMS с логином и паролем от кабинета." />
      <div className="flex flex-col rounded-[14px] border border-line bg-input px-3.5">
        {row('Компания', `${d.company.legalName} · ИНН ${d.company.inn}`)}
        {row('Владелец', `${d.company.ownerName} · ${d.company.email}`)}
        {row('Заведение', `${d.venue.name} · ${d.venue.formats.join(', ')}`)}
        {row('Адрес', d.venue.address)}
        {row('Вместимость', d.venue.capacity ? `${d.venue.capacity} гостей` : '')}
        {row('Выплаты', `${d.payout.recipient} · счёт •••${d.payout.account.slice(-4)}`)}
        {row(
          'Меню',
          d.menu
            .filter((m) => m.title.trim())
            .map((m) => `${m.title} ${m.price ? formatRub(m.price) : ''}`)
            .join(', '),
        )}
      </div>
    </>
  );
}
