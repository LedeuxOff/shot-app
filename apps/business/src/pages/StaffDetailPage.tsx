import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Button, Field, cn, useToast } from '@shot/ui';
import { VENUE_ROLE_PERMISSIONS, type OrgStaffDetail, type VenueRole } from '@shot/shared';
import { useSession } from '@/app/session';
import { Icon } from '@/components/Icon';
import { PageHeader } from '@/layout/PageHeader';
import { ApiError } from '@/lib/api';
import { fmtTime, fmtWhen } from '@/features/gifts/format';
import { useStaffMember, useStaffMutations } from '@/features/staff/api';
import { initials, PERMISSION_INFO, ROLE_INFO, seenText, StaffAvatar, StatusPill } from '@/features/staff/shared';
import { PhoneField, toPhoneMask } from '@/components/PhoneField';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Что-то пошло не так');

/** /staff/new и /staff/:id — отдельная страница сотрудника (макет Staff, вид detail) */
export function StaffDetailPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const { data, isPending, isError } = useStaffMember(isNew ? undefined : id);

  if (!isNew && isPending) return <Crumb title="…" />;
  if (!isNew && (isError || !data)) {
    return (
      <>
        <Crumb title="Не найден" />
        <PageHeader title="Сотрудник не найден" />
      </>
    );
  }
  // key — чтобы форма пересоздалась при переходе с «нового» на созданного
  return <StaffForm key={data?.id ?? 'new'} member={isNew ? null : data!} />;
}

function Crumb({ title }: { title: string }) {
  return (
    <Link to="/staff" className="-mb-1.5 inline-flex max-w-full items-center gap-2 self-start text-[13px] font-bold text-muted no-underline">
      <Icon name="chevronLeft" size={16} />
      Сотрудники
      <span className="opacity-50">/</span>
      <span className="truncate text-text">{title}</span>
    </Link>
  );
}

function StaffForm({ member }: { member: OrgStaffDetail | null }) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { venue } = useSession();
  const { create, update, reset, setDisabled } = useStaffMutations();

  const [first, ...rest] = (member?.name ?? '').split(/\s+/);
  const [firstName, setFirstName] = useState(first ?? '');
  const [lastName, setLastName] = useState(rest.join(' '));
  const [phone, setPhone] = useState(toPhoneMask(member?.phone));
  const [role, setRole] = useState<VenueRole>(member?.role ?? 'bartender');
  /** пароль, только что выданный сервером (после создания приходит через state навигации) */
  const [temp, setTemp] = useState<string | undefined>((location.state as { tempPassword?: string } | null)?.tempPassword);

  const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
  const lockedOwner = Boolean(member?.isOwnerAccount && !member.isSelf);
  const dirty = !member || name !== member.name || (phone || null) !== (toPhoneMask(member.phone) || null) || role !== member.role;
  const busy = create.isPending || update.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = { name, phone: phone || null, role };
    if (!member) {
      create.mutate(input, {
        onSuccess: ({ member: created, tempPassword }) => {
          toast.success('Доступ создан', 'Передайте сотруднику логин и временный пароль');
          navigate(`/staff/${created.id}`, { replace: true, state: { tempPassword } });
        },
        onError: (err) => toast.error(errorText(err)),
      });
    } else {
      update.mutate({ id: member.id, ...input }, { onSuccess: () => toast.success('Сохранено'), onError: (err) => toast.error(errorText(err)) });
    }
  };

  const doReset = () =>
    member &&
    reset.mutate(member.id, {
      onSuccess: (r) => (setTemp(r.tempPassword), toast.success('Пароль сброшен', 'Сотрудника выкинуло из кабинета на всех устройствах')),
      onError: (err) => toast.error(errorText(err)),
    });

  const toggleAccess = () =>
    member &&
    setDisabled.mutate(
      { id: member.id, disabled: member.status !== 'disabled' },
      {
        onSuccess: (m) => toast.success(m.status === 'disabled' ? 'Доступ отключён' : 'Доступ включён'),
        onError: (err) => toast.error(errorText(err)),
      },
    );

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success('Скопировано'),
      () => toast.error('Не удалось скопировать'),
    );

  const title = member ? member.name : 'Новый сотрудник';
  const allowed = VENUE_ROLE_PERMISSIONS[role];
  const panel = 'flex min-w-0 flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-4 md:p-[22px]';
  const label = 'text-[13px] font-bold';
  const box = 'flex h-[46px] items-center gap-2 rounded-xl border border-line bg-input px-3.5';

  return (
    <form onSubmit={submit} className="flex flex-col gap-3.5 md:gap-5" noValidate>
      <Crumb title={title} />
      <PageHeader title={title} />

      <div className="flex flex-col gap-3.5 md:gap-5 lg:grid lg:grid-cols-2 lg:items-start">
        <section className={panel}>
          <div className="flex items-center gap-3.5">
            {member ? (
              <StaffAvatar m={member} size={60} />
            ) : (
              <span className="flex size-[60px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-line text-[22px] font-bold text-muted">
                {initials(name) || '+'}
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="truncate font-display text-lg font-bold md:text-xl">{name || title}</span>
              <span className="text-xs text-muted">
                {member ? `${ROLE_INFO[member.role].label} · ${seenText(member)}` : 'Получит свой логин в аккаунт заведения'}
              </span>
            </span>
            {member && <StatusPill status={member.status} />}
          </div>

          {member && (
            <div className="grid grid-cols-3 gap-2">
              <Stat v={String(member.stats.qr30d)} l="QR за 30 дней" />
              <Stat v={String(member.stats.actions30d)} l="действий за 30 дней" />
              <Stat v={fmtWhen(member.since)} l="в команде с" />
            </div>
          )}

          <div className="grid gap-3.5 md:grid-cols-2">
            <Field label="Имя" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoFocus={!member} required />
            <Field label="Фамилия" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>

          <div className="flex flex-col gap-3.5 rounded-[14px] border border-line bg-input p-4">
            <span className="inline-flex items-center gap-2 text-[13px] font-extrabold text-acc-ink">
              <Icon name="lock" size={16} />
              Вход в аккаунт «{venue?.name}»
            </span>
            <div className="grid gap-3.5 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={label}>Логин</span>
                <span className={cn(box, 'bg-panel font-mono text-sm', !member && 'text-muted')}>
                  <span className="min-w-0 flex-1 truncate">{member?.login ?? `имя.${venue?.loginSuffix ?? 'заведение'}`}</span>
                  {member && (
                    <button type="button" onClick={() => void copy(member.login)} className="cursor-pointer font-sans text-xs font-extrabold text-acc-ink">
                      Копировать
                    </button>
                  )}
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className={label}>Пароль</span>
                {temp ? (
                  <span className={cn(box, 'border-[1.5px] border-dashed border-acc-ink bg-acc-soft')}>
                    <span className="flex-1 font-mono text-[15px] tracking-[0.04em]">{temp}</span>
                    <button type="button" onClick={() => void copy(temp)} className="cursor-pointer text-xs font-extrabold text-acc-ink">
                      Копировать
                    </button>
                  </span>
                ) : member ? (
                  <span className={cn(box, 'bg-panel')}>
                    <span className="flex-1 tracking-[0.2em]">••••••••</span>
                    {!member.isSelf && !member.isOwnerAccount && (
                      <button type="button" onClick={doReset} disabled={reset.isPending} className="cursor-pointer text-[13px] font-extrabold text-acc-ink">
                        Сбросить
                      </button>
                    )}
                  </span>
                ) : (
                  <span className={cn(box, 'bg-panel text-sm text-muted')}>Выдадим после создания</span>
                )}
              </div>
            </div>
            <span className="text-xs leading-[1.4] text-muted">
              {temp
                ? 'Временный пароль. Передайте его сотруднику — при первом входе он задаст свой. Больше мы его не покажем.'
                : member?.isOwnerAccount && !member.isSelf
                  ? 'Пароль владельца восстанавливается только через поддержку Shot.'
                  : 'Пароль знает только сотрудник. Если забыл — сбросьте, и мы выдадим временный.'}
            </span>
            <PhoneField label="Телефон для восстановления" value={phone} onChange={setPhone} />
            {member && (
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted">
                <span className={cn('size-2 rounded-full', member.lastSeenAt ? 'bg-ok' : 'bg-ghost')} />
                {member.lastSeenAt ? `Последний вход ${fmtWhen(member.lastSeenAt)}, ${fmtTime(member.lastSeenAt)}` : 'Ещё не входил(а)'}
              </span>
            )}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-3.5 md:gap-5">
          <section className={panel}>
            <div className="flex flex-col gap-1.5">
              <span className={label}>Роль в «{venue?.name}»</span>
              <div className="grid gap-2 md:grid-cols-3">
                {(['owner', 'admin', 'bartender'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={role === r}
                    disabled={lockedOwner}
                    onClick={() => setRole(r)}
                    className={cn(
                      'flex cursor-pointer flex-col items-start gap-[3px] rounded-xl px-3 py-[11px] text-left disabled:cursor-not-allowed disabled:opacity-60',
                      role === r ? 'border-[1.5px] border-acc-ink bg-acc-soft' : 'border border-line bg-input',
                    )}
                  >
                    <b className="text-sm">{ROLE_INFO[r].label}</b>
                    <span className="text-xs leading-[1.35] text-muted">{ROLE_INFO[r].desc}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-2">
                <span className={label}>Доступы роли</span>
                <span className="inline-flex items-center gap-[5px] text-xs text-muted">
                  <Icon name="lock" size={14} />
                  задаются ролью
                </span>
              </span>
              <div className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-input">
                {PERMISSION_INFO.map(([p, title, where]) => {
                  const on = allowed.includes(p);
                  return (
                    <div key={p} className="flex items-center gap-3 border-b border-line px-3.5 py-2.5 last:border-b-0">
                      <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-black', on ? 'bg-ok-bg text-ok' : 'bg-panel-2 text-muted')}>
                        {on ? '✓' : '—'}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-px">
                        <span className={cn('text-sm font-bold', !on && 'text-muted')}>{title}</span>
                        <span className="text-xs text-muted">{where}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {member && (
            <section className={panel}>
              <span className={label}>Журнал действий</span>
              {member.log.length ? (
                <div className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-input">
                  {member.log.map((l, i) => (
                    <div key={i} className="flex items-baseline gap-3 border-b border-line px-3.5 py-2.5 last:border-b-0">
                      <span className="w-[82px] shrink-0 text-xs font-bold text-muted tabular-nums">
                        {fmtWhen(l.at) === fmtTime(l.at) ? fmtTime(l.at) : `${fmtWhen(l.at)} ${fmtTime(l.at)}`}
                      </span>
                      <span className="min-w-0 flex-1 text-[13px] leading-[1.4]">{l.text}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <span className="text-sm text-muted">Пока ничего не делал(а)</span>
              )}
            </section>
          )}
        </div>
      </div>

      <div className="sticky bottom-4 flex flex-col items-end gap-2.5 pt-1 md:static">
        <div className="flex w-full flex-row-reverse flex-wrap gap-2.5 md:w-auto">
          <Button type="submit" className="min-w-[180px] flex-1 md:flex-none" disabled={busy || !dirty || firstName.trim().length < 2}>
            {busy ? 'Сохраняем…' : member ? 'Сохранить' : 'Создать доступ'}
          </Button>
          {member && !member.isSelf && !member.isOwnerAccount && (
            <Button type="button" variant="ghost" className={cn('flex-1 md:flex-none', member.status !== 'disabled' && 'text-hot')} onClick={toggleAccess} disabled={setDisabled.isPending}>
              {member.status === 'disabled' ? 'Включить доступ' : 'Отключить доступ'}
            </Button>
          )}
        </div>
        {member?.isSelf && member.role === 'owner' && (
          <span className="text-xs leading-[1.4] text-muted">
            Это вы. Чтобы передать заведение другому владельцу, назначьте его владельцем — после этого сможете сменить свою роль.
          </span>
        )}
      </div>
    </form>
  );
}

function Stat({ v, l }: { v: string; l: string }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5 rounded-xl border border-line bg-input px-3 py-2.5">
      <b className="truncate font-display text-[17px]">{v}</b>
      <span className="text-xs text-muted">{l}</span>
    </span>
  );
}
