import type { OrgStaffMember, StaffStatus, VenuePermission, VenueRole } from '@shot/shared';
import { cn } from '@shot/ui';
import { fmtAgo } from '@/features/gifts/format';

export const ROLE_INFO: Record<VenueRole, { label: string; desc: string }> = {
  owner: { label: 'Владелец', desc: 'Все права' },
  admin: { label: 'Администратор', desc: 'QR, публикации, меню, события, отзывы' },
  bartender: { label: 'Бармен', desc: 'QR и публикации' },
};

export const PERMISSION_INFO: [VenuePermission, string, string][] = [
  ['qr.redeem', 'Погашение QR', 'Угощения и QR'],
  ['content.publish', 'Публикации и сторис', 'Публикации'],
  ['menu.manage', 'Меню и события', 'Меню · События'],
  ['reviews.reply', 'Ответы на отзывы', 'Отзывы'],
  ['finance.manage', 'Финансы и выплаты', 'Финансы'],
  ['team.manage', 'Сотрудники и доступы', 'Сотрудники'],
];

const STATUS: Record<StaffStatus, [string, string]> = {
  active: ['Активен', 'bg-ok-bg text-ok'],
  invited: ['Приглашён', 'bg-warn-bg text-warn'],
  disabled: ['Отключён', 'bg-panel-2 text-muted'],
};

export function StatusPill({ status }: { status: StaffStatus }) {
  return <span className={cn('shrink-0 rounded-lg px-[9px] py-1 text-xs font-bold whitespace-nowrap', STATUS[status][1])}>{STATUS[status][0]}</span>;
}

const ROLE_TAG: Record<VenueRole, string> = {
  owner: 'bg-acc text-on-acc',
  admin: 'bg-acc-soft text-acc-ink',
  bartender: 'bg-panel-2 text-text',
};

export function RoleTag({ role }: { role: VenueRole }) {
  return <span className={cn('rounded-lg px-2 py-[3px] text-[11px] font-extrabold', ROLE_TAG[role])}>{ROLE_INFO[role].label}</span>;
}

const COLORS = ['#7A3CFF', '#FF6A2B', '#36C5F0', '#E0407B', '#1F7A3A', '#8A8A92'];

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

export function StaffAvatar({ m, size = 44 }: { m: Pick<OrgStaffMember, 'id' | 'name' | 'status'>; size?: number }) {
  const color = COLORS[[...m.id].reduce((h, c) => h + c.charCodeAt(0), 0) % COLORS.length];
  return (
    <span
      className={cn('flex shrink-0 items-center justify-center rounded-full font-extrabold text-white', m.status !== 'active' && 'opacity-50')}
      style={{ width: size, height: size, background: color, fontSize: Math.round(size * 0.32) }}
    >
      {initials(m.name)}
    </span>
  );
}

/** «QR сегодня: 18» / «в сети 5 мин назад» / «ещё не входил» */
export function seenText(m: OrgStaffMember): string {
  if (m.status === 'disabled') return 'доступ отключён';
  if (m.qrToday > 0) return `погашено QR сегодня: ${m.qrToday}`;
  if (m.lastSeenAt) return `был(а) в сети ${fmtAgo(m.lastSeenAt)}`;
  return 'ещё не входил(а)';
}
