import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useBlocker, useSearchParams } from 'react-router';
import { useSession } from '@/app/session';
import { Button, Field, cn, useToast } from '@shot/ui';
import {
  AGE_LIMITS,
  isSeatKind,
  itemInside,
  VENUE_FEATURES,
  VENUE_LIMITS,
  type OrgVenuePatch,
  type OrgVenueProfile,
} from '@shot/shared';
import { Icon } from '@/components/Icon';
import { HoursEditor } from '@/components/HoursEditor';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError } from '@/lib/api';
import { pickFile, uploadImage } from '@/lib/upload';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useVenueMutations, useVenueProfile } from '@/features/venue/api';
import { PhoneField, toPhoneMask } from '@/components/PhoneField';
import { useVenueSettings } from '@/lib/settings';
import { useFloors } from '@/features/bookings/api';
import { FloorEditor } from '@/features/bookings/FloorEditor';

/** Поля, которые сохраняются кнопкой «Сохранить». Фото, обложка и логотип сохраняются сразу после загрузки. */
type Draft = Required<Pick<OrgVenuePatch, 'name' | 'capacity' | 'description' | 'avgCheck' | 'ageLimit' | 'features' | 'hours' | 'entranceHint' | 'phone' | 'website' | 'telegram' | 'instagram' | 'vk'>>;

const toDraft = (p: OrgVenueProfile): Draft => ({
  name: p.name,
  capacity: p.capacity,
  description: p.description ?? '',
  avgCheck: p.avgCheck ?? '',
  ageLimit: p.ageLimit,
  features: p.features,
  hours: p.hours,
  entranceHint: p.entranceHint ?? '',
  phone: toPhoneMask(p.phone),
  website: p.website ?? '',
  telegram: p.telegram ? '@' + p.telegram : '',
  instagram: p.instagram ? '@' + p.instagram : '',
  vk: p.vk ?? '',
});

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');
const FALLBACK_COVER =
  'radial-gradient(circle at 20% 30%, #FF6A2B 0, transparent 40%), radial-gradient(circle at 70% 70%, #7A3CFF 0, transparent 45%), radial-gradient(circle at 90% 10%, #E0407B 0, transparent 30%), #1A1020';
const PHOTO_GOAL = 8;

type ProfileTab = 'info' | 'plan';
const seatsWord = (n: number) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? 'стол' : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 'стола' : 'столов';
};

export function ProfilePage() {
  const { data } = useVenueProfile();
  const [params, setParams] = useSearchParams();
  const tab: ProfileTab = params.get('tab') === 'plan' ? 'plan' : 'info';
  const floors = useFloors();
  const pro = useSession().venue?.plan === 'pro';
  // признак «есть схема»: сколько столов стоит внутри стен
  const seats = (floors.data ?? []).reduce((n, f) => n + f.items.filter((i) => isSeatKind(i.kind) && itemInside(i, f.outline)).length, 0);
  const tabs = (
    <div role="tablist" aria-label="Раздел профиля" className="flex gap-0.5 self-start rounded-xl border border-line bg-panel p-[3px]">
      {(
        [
          ['info', 'Основное'],
          ['plan', 'Схема зала'],
        ] as const
      ).map(([t, label]) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={tab === t}
          onClick={() => setParams(t === 'plan' ? { tab: 'plan' } : {}, { replace: true })}
          className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-[9px] px-3.5 text-[13px] font-bold transition', tab === t ? 'bg-text text-bg' : 'text-muted hover:text-text')}
        >
          {label}
          {t === 'plan' && !pro && <span className="rounded-md bg-acc px-1.5 py-0.5 text-[11px] font-extrabold text-on-acc">✦ Pro</span>}
          {t === 'plan' && pro && floors.data && (
            <span className={cn('rounded-md px-1.5 py-0.5 text-[11px] font-extrabold', seats ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn')}>{seats ? `${seats} ${seatsWord(seats)}` : floors.data.length ? 'нет столов' : 'не нарисована'}</span>
          )}
        </button>
      ))}
    </div>
  );
  return (
    <>
      {/* форма остаётся смонтированной, чтобы не потерять несохранённые правки при переключении вкладок */}
      <div className={tab === 'info' ? 'contents' : 'hidden'}>{data ? <ProfileForm key={data.id} profile={data} tabs={tabs} /> : <PageHeader title="Профиль заведения" />}</div>
      {tab === 'plan' && (
        <>
          <PageHeader title="Профиль заведения" />
          {tabs}
          {pro ? <FloorPlanTab /> : <PlanLocked />}
        </>
      )}
    </>
  );
}

function PlanLocked() {
  return (
    <section className="flex flex-col items-center gap-6 rounded-[18px] border border-line bg-panel p-4 md:p-7 lg:flex-row">
      <div className="aspect-[446/250] max-h-[360px] w-full min-w-0 flex-1 rounded-[14px] border border-line bg-input bg-[radial-gradient(var(--line)_1px,transparent_1px)] bg-[length:16px_16px] p-4 opacity-55">
        <svg width="100%" height="100%" viewBox="0 0 446 250" preserveAspectRatio="xMidYMid meet" aria-hidden="true" className="text-acc-ink">
          <polygon points="10,70 130,10 436,10 436,150 360,244 10,244" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="86" cy="80" r="20" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="144" cy="56" r="20" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <rect x="40" y="110" width="56" height="40" rx="8" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <rect x="116" y="110" width="56" height="40" rx="8" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <rect x="214" y="120" width="116" height="44" rx="12" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <rect x="214" y="178" width="116" height="44" rx="12" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <rect x="204" y="22" width="136" height="30" rx="8" fill="currentColor" opacity=".25" />
        </svg>
      </div>
      <div className="flex w-full shrink-0 flex-col gap-3 lg:w-[420px]">
        <span className="self-start rounded-lg bg-acc px-2.5 py-1 text-xs font-extrabold text-on-acc">✦ Shot Pro</span>
        <h2 className="m-0 font-display text-xl font-bold md:text-2xl">Конструктор схемы зала</h2>
        <span className="text-[13px] text-muted">Нарисуйте зал любой формы, расставьте столы, отметьте входы, окна и VIP-зоны. Гости увидят схему и выберут место сами — брони по схеме приходят чаще и реже срываются.</span>
        <div className="flex flex-wrap gap-2">
          <Link to="/tariff" className="inline-flex h-11 items-center rounded-xl bg-acc px-4 text-sm font-bold text-on-acc no-underline hover:brightness-95">
            Подключить Pro
          </Link>
          <Link to="/bookings" className="inline-flex h-11 items-center rounded-xl border border-line bg-panel px-4 text-sm font-bold text-text no-underline hover:bg-panel-2">
            Принимать брони списком
          </Link>
        </div>
        <span className="text-xs text-muted">На базовом тарифе брони работают по списку столов — без схемы.</span>
      </div>
    </section>
  );
}

function FloorPlanTab() {
  const floors = useFloors();
  if (floors.isPending) return <div className="h-[480px] animate-pulse rounded-[18px] border border-line bg-panel" />;
  if (floors.isError) return <section className="rounded-[18px] border border-line bg-panel p-6 text-sm text-bad">Не удалось загрузить схему зала. Обновите страницу.</section>;
  return <FloorEditor floors={floors.data} />;
}

function ProfileForm({ profile, tabs }: { profile: OrgVenueProfile; tabs: ReactNode }) {
  const toast = useToast();
  const desktop = useIsDesktop();
  const settings = useVenueSettings();
  const { update, addPhoto, removePhoto } = useVenueMutations();
  const [draft, setDraft] = useState<Draft>(() => toDraft(profile));
  const [uploading, setUploading] = useState<'cover' | 'logo' | 'photo' | null>(null);

  const saved = useMemo(() => toDraft(profile), [profile]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  // не потерять правки при уходе со страницы
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Есть несохранённые изменения. Уйти без сохранения?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  const save = () =>
    update.mutate(draft, {
      // сервер приводит ссылки к единому виду (t.me/bar → @bar) — показываем, как сохранилось
      onSuccess: (p) => {
        setDraft(toDraft(p));
        toast.success('Профиль сохранён', 'Гости увидят изменения в приложении');
      },
      onError: (e) => toast.error(errorText(e)),
    });

  const upload = async (kind: 'cover' | 'logo' | 'photo') => {
    const file = await pickFile();
    if (!file) return;
    setUploading(kind);
    try {
      const { key } = await uploadImage(kind, file);
      if (kind === 'photo') await addPhoto.mutateAsync(key);
      else await update.mutateAsync(kind === 'cover' ? { coverKey: key } : { logoKey: key });
      toast.success(kind === 'cover' ? 'Обложка обновлена' : kind === 'logo' ? 'Логотип обновлён' : 'Фото добавлено');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setUploading(null);
    }
  };

  const hotFrom = Math.ceil(draft.capacity * settings.hotThreshold);
  const card = 'flex min-w-0 flex-col gap-4 rounded-[18px] border border-line bg-panel p-4 md:p-[22px]';
  const h2 = 'm-0 font-display text-[15px] font-medium md:text-[17px]';

  const side = (
    <>
      <Preview profile={profile} draft={draft} />
      <Completeness profile={profile} draft={draft} />
    </>
  );

  return (
    <>
      <PageHeader
        title="Профиль заведения"
        actions={
          <>
            {dirty && <span className="hidden text-[13px] font-semibold text-warn lg:inline">Есть несохранённые изменения</span>}
            <Button onClick={save} disabled={!dirty || update.isPending}>
              {update.isPending ? 'Сохраняем…' : 'Сохранить'}
            </Button>
          </>
        }
      />
      {tabs}

      <section className="flex flex-col gap-3.5 rounded-[20px] border border-line bg-panel p-3 md:flex-row md:items-center md:gap-6 md:p-4">
        <div
          className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[14px] bg-cover bg-center md:w-[300px] lg:w-[400px]"
          style={{ backgroundImage: profile.coverUrl ? `url(${profile.coverUrl})` : FALLBACK_COVER }}
        >
          <button
            type="button"
            onClick={() => void upload('cover')}
            disabled={uploading !== null}
            className="absolute top-3 right-3 inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] bg-black/50 px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
          >
            <Icon name="camera" size={16} />
            {uploading === 'cover' ? 'Загружаем…' : 'Сменить обложку'}
          </button>
          <span className="absolute bottom-2.5 left-2.5 rounded-[7px] bg-black/45 px-[7px] py-[3px] text-[11px] font-extrabold text-white">16:9</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 md:gap-4">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => void upload('logo')}
              disabled={uploading !== null}
              aria-label="Сменить логотип"
              className="relative z-[1] flex size-[60px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-acc bg-cover bg-center font-display text-2xl font-bold text-on-acc md:size-[72px] md:text-[28px]"
              style={profile.logoUrl ? { backgroundImage: `url(${profile.logoUrl})` } : undefined}
            >
              {!profile.logoUrl && draft.name.charAt(0).toUpperCase()}
              <span className="absolute -right-0.5 -bottom-0.5 flex size-[26px] items-center justify-center rounded-full border-[3px] border-panel bg-text text-bg">
                <Icon name="pencil" size={14} />
              </span>
            </button>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate font-display text-xl font-bold md:text-2xl">{draft.name}</span>
              <span className="truncate text-[13px] text-muted">{profile.address}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 md:gap-6">
            <HeroStat v={profile.rating ? profile.rating.toFixed(1).replace('.', ',') : '—'} l="рейтинг" />
            <HeroStat v={String(profile.reviews)} l="отзывов" />
            {profile.onMap && (
              <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-ok-bg px-2.5 py-1.5 text-xs font-extrabold text-ok">
                <span className="size-[7px] rounded-full bg-ok" />
                На карте
              </span>
            )}
          </div>
          <span className="text-xs leading-[1.4] text-muted">Обложка — 16:9, от 1600×900. Логотип — квадрат, от 400×400; в приложении показывается в круге. JPG, PNG или WebP до 10 МБ.</span>
        </div>
      </section>

      <div className="flex flex-col gap-3.5 md:gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        {!desktop && <div className="hidden grid-cols-2 items-start gap-4 md:grid">{side}</div>}

        <div className="flex min-w-0 flex-col gap-3.5 md:gap-5">
          <section className={card}>
            <h2 className={h2}>Основное</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Название" value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={VENUE_LIMITS.name} />
              <Field label="Средний чек" value={draft.avgCheck ?? ''} onChange={(e) => set('avgCheck', e.target.value)} maxLength={VENUE_LIMITS.avgCheck} placeholder="1 500 – 2 500 ₽" />
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-bold">Описание</span>
                <span className="text-xs text-muted">
                  {(draft.description ?? '').length} / {VENUE_LIMITS.description}
                </span>
              </span>
              <textarea
                value={draft.description ?? ''}
                onChange={(e) => set('description', e.target.value)}
                maxLength={VENUE_LIMITS.description}
                rows={4}
                placeholder="Формат, музыка, фирменные напитки — то, ради чего к вам идут"
                className="w-full resize-none rounded-xl border border-line bg-input px-3.5 py-3 text-[15px] leading-[1.5] font-medium text-text outline-none focus:border-acc-ink focus:ring-4 focus:ring-acc-soft"
              />
            </label>
            <div className="grid gap-4 md:grid-cols-2">
              <Field
                label="Вместимость"
                inputMode="numeric"
                value={String(draft.capacity || '')}
                onChange={(e) => set('capacity', Number(e.target.value.replace(/\D/g, '').slice(0, 4)))}
                trailing={<span className="text-sm text-muted">гостей</span>}
                hint={`HOT включается с ${hotFrom} гостей`}
              />
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-bold">Возраст на входе</span>
                <span className="relative">
                  <select
                    value={draft.ageLimit}
                    onChange={(e) => set('ageLimit', Number(e.target.value))}
                    className="h-12 w-full cursor-pointer appearance-none rounded-xl border border-line bg-input px-3.5 pr-10 text-[15px] font-medium text-text outline-none focus:border-acc-ink"
                  >
                    {AGE_LIMITS.map((a) => (
                      <option key={a} value={a}>
                        {a}+
                      </option>
                    ))}
                  </select>
                  <Icon name="caret" size={16} className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 opacity-60" />
                </span>
              </label>
            </div>
          </section>

          <section className={card}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={h2}>Особенности</h2>
              <span className="text-xs text-muted">Используются в фильтрах поиска</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {VENUE_FEATURES.map((f) => {
                const on = draft.features.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set('features', on ? draft.features.filter((x) => x !== f) : [...draft.features, f])}
                    className={cn('h-[38px] cursor-pointer rounded-[19px] border px-3.5 text-[13px] font-bold', on ? 'border-text bg-text text-bg' : 'border-line text-text hover:bg-panel-2')}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </section>

          <section className={card}>
            <h2 className={h2}>Часы работы</h2>
            <HoursEditor value={draft.hours} onChange={(v) => set('hours', v)} />
            <span className="text-xs text-muted">Если время закрытия меньше открытия — заведение работает после полуночи.</span>
          </section>

          <section className={card}>
            <h2 className={h2}>Адрес и контакты</h2>
            <Field label="Адрес" value={profile.address} readOnly hint="Адрес меняется через поддержку Shot — от него зависит геолокация чек-инов" />
            <Field label="Как найти вход" value={draft.entranceHint ?? ''} onChange={(e) => set('entranceHint', e.target.value)} maxLength={VENUE_LIMITS.entrance} placeholder="Арка справа, дверь в подвал" />
            <div className="grid gap-4 md:grid-cols-2">
              <PhoneField label="Телефон" value={draft.phone ?? ''} onChange={(v) => set('phone', v)} />
              <Field label="Сайт" value={draft.website ?? ''} onChange={(e) => set('website', e.target.value)} maxLength={VENUE_LIMITS.link} placeholder="your-bar.ru" inputMode="url" />
              <Field label="Telegram" value={draft.telegram ?? ''} onChange={(e) => set('telegram', e.target.value)} maxLength={VENUE_LIMITS.social} placeholder="@your_bar или t.me/your_bar" />
              <Field label="Instagram" value={draft.instagram ?? ''} onChange={(e) => set('instagram', e.target.value)} maxLength={VENUE_LIMITS.social} placeholder="@your_bar" />
              <Field label="ВКонтакте" value={draft.vk ?? ''} onChange={(e) => set('vk', e.target.value)} maxLength={VENUE_LIMITS.social} placeholder="vk.com/your_bar" />
            </div>
            <span className="text-xs text-muted">Гости увидят в разделе «Контакты» только заполненные поля. Можно вставить ссылку или имя аккаунта.</span>
          </section>

          <section className={card}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={h2}>Фото заведения</h2>
              <span className="text-xs text-muted">
                {profile.photos.length} из {VENUE_LIMITS.photos}
              </span>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {profile.photos.map((p) => (
                <span key={p.id} className="group relative size-[98px] shrink-0 overflow-hidden rounded-[14px] bg-panel-2 md:size-[112px] lg:size-[120px]">
                  <img src={p.url} alt="" className="size-full object-cover" loading="lazy" />
                  <button
                    type="button"
                    aria-label="Удалить фото"
                    onClick={() => removePhoto.mutate(p.id, { onError: (e) => toast.error(errorText(e)) })}
                    className="absolute top-1.5 right-1.5 flex size-8 cursor-pointer items-center justify-center rounded-[9px] bg-black/55 text-white opacity-100 transition md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </span>
              ))}
              {profile.photos.length < VENUE_LIMITS.photos && (
                <button
                  type="button"
                  aria-label="Добавить фото"
                  onClick={() => void upload('photo')}
                  disabled={uploading !== null}
                  className="flex size-[98px] shrink-0 cursor-pointer items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-line text-muted hover:text-text disabled:opacity-60 md:size-[112px] lg:size-[120px]"
                >
                  {uploading === 'photo' ? <span className="text-xs font-bold">Загружаем…</span> : <Icon name="plus" size={22} />}
                </button>
              )}
            </div>
            <span className="text-xs leading-[1.4] text-muted">Это постоянные фото интерьера для карточки. Публикации и сторис команда выкладывает из мобильного приложения.</span>
          </section>
        </div>

        {desktop && <div className="sticky top-6 flex flex-col gap-4">{side}</div>}
      </div>

      <div className="sticky bottom-4 md:hidden">
        <Button size="lg" block onClick={save} disabled={!dirty || update.isPending} className="shadow-[0_10px_30px_rgb(0_0_0/0.35)]">
          {update.isPending ? 'Сохраняем…' : dirty ? 'Сохранить изменения' : 'Всё сохранено'}
        </Button>
      </div>
    </>
  );
}

function HeroStat({ v, l }: { v: string; l: string }) {
  return (
    <span className="flex flex-col gap-px">
      <b className="font-display text-[17px]">{v}</b>
      <span className="text-xs text-muted">{l}</span>
    </span>
  );
}

function Preview({ profile, draft }: { profile: OrgVenueProfile; draft: Draft }) {
  const featLine = draft.features.slice(0, 3).join(' · ') || 'Добавьте особенности';
  return (
    <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-4 md:p-[22px]">
      <span className="text-[11px] font-bold tracking-[0.06em] text-acc-ink uppercase">Карточка в приложении</span>
      <div className="overflow-hidden rounded-[18px] border border-line bg-input">
        <div className="relative aspect-video bg-cover bg-center" style={{ backgroundImage: profile.coverUrl ? `url(${profile.coverUrl})` : FALLBACK_COVER }}>
          <span className="absolute top-2.5 left-2.5 rounded-lg bg-[linear-gradient(90deg,#FF3D00,#FF9A2B)] px-2 py-1 text-[11px] font-black tracking-[0.05em] text-white shadow-[0_0_16px_rgb(255_106_43/0.7)]">HOT</span>
        </div>
        <div className="flex flex-col gap-1.5 px-3.5 py-3">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate font-display text-[17px] font-bold">{draft.name || 'Название'}</span>
            {profile.rating && <span className="rounded-lg bg-acc px-2 py-[3px] text-[13px] font-extrabold text-on-acc">{profile.rating.toFixed(1).replace('.', ',')}</span>}
          </span>
          <span className="text-xs text-muted">{featLine}</span>
          <span className="mt-0.5 block h-1.5 rounded-[3px] bg-panel-2">
            <span className="block h-full w-[82%] rounded-[3px] bg-[linear-gradient(90deg,var(--acc),#FF6A2B)]" />
          </span>
          <span className="text-xs text-muted">Вместимость {draft.capacity} · {draft.ageLimit}+</span>
          <div className="mt-1 flex gap-1.5">
            <span className="flex h-[34px] flex-1 items-center justify-center rounded-[10px] bg-acc text-[13px] font-extrabold text-on-acc">Я здесь</span>
            <span className="flex h-[34px] flex-1 items-center justify-center rounded-[10px] bg-panel-2 text-[13px] font-extrabold">Маршрут</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Completeness({ profile, draft }: { profile: OrgVenueProfile; draft: Draft }) {
  const checks: [boolean, ReactNode][] = [
    [Boolean(draft.description?.trim()) && draft.features.length > 0, 'Описание и особенности'],
    [draft.hours.some((h) => h.open) && Boolean(draft.phone || draft.website || draft.telegram || draft.instagram || draft.vk), 'Часы и контакты'],
    [Boolean(profile.coverUrl && profile.logoUrl), 'Обложка и логотип'],
    [
      profile.photos.length >= PHOTO_GOAL,
      profile.photos.length >= PHOTO_GOAL ? 'Фото интерьера' : `Ещё ${PHOTO_GOAL - profile.photos.length} фото интерьера`,
    ],
  ];
  const pct = Math.round((checks.filter(([ok]) => ok).length / checks.length) * 100);
  return (
    <section className="flex flex-col gap-3 rounded-[18px] border border-line bg-panel p-4 md:p-[22px]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 font-display text-[15px] font-medium md:text-[17px]">Профиль заполнен</h2>
        <b className="font-display text-[17px] text-acc-ink">{pct}%</b>
      </div>
      <span className="relative block h-2 rounded bg-panel-2">
        <span className="absolute inset-y-0 left-0 rounded bg-acc" style={{ width: `${pct}%` }} />
      </span>
      {checks.map(([ok, label], i) => (
        <span key={i} className="flex items-center gap-2.5 text-sm font-semibold">
          {ok ? (
            <span className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-ok-bg text-xs font-extrabold text-ok">✓</span>
          ) : (
            <span className="size-[22px] shrink-0 rounded-full border-[1.5px] border-line" />
          )}
          {label}
        </span>
      ))}
      <span className="text-xs leading-[1.4] text-muted">Заполненные профили чаще показываются в «Популярном».</span>
    </section>
  );
}
