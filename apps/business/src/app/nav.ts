import type { IconName } from '@/components/Icon';
import { VenuePermission } from '@shot/shared';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Пункт виден, только если у роли есть это право */
  permission?: VenuePermission;
  /** метка «новое» */
  isNew?: boolean;
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Обзор', icon: 'overview' },
  { to: '/profile', label: 'Профиль заведения', icon: 'venue', permission: VenuePermission.Team },
  { to: '/menu', label: 'Меню', icon: 'menu', permission: VenuePermission.ManageMenuEvents },
  { to: '/gifts', label: 'Угощения и QR', icon: 'gifts', permission: VenuePermission.RedeemQr },
  { to: '/bookings', label: 'Бронирования', icon: 'bookings', permission: VenuePermission.ManageMenuEvents, isNew: true },
  { to: '/events', label: 'События', icon: 'events', permission: VenuePermission.ManageMenuEvents },
  { to: '/posts', label: 'Публикации', icon: 'posts', permission: VenuePermission.Publish },
  { to: '/reviews', label: 'Отзывы', icon: 'reviews', permission: VenuePermission.ReplyReviews },
  { to: '/finance', label: 'Финансы', icon: 'finance', permission: VenuePermission.Finance },
  { to: '/staff', label: 'Сотрудники', icon: 'staff', permission: VenuePermission.Team },
];
