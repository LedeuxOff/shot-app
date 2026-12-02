/** Роль сотрудника внутри аккаунта заведения. Права задаются ролью, не человеком. */
export const VenueRole = {
  Owner: 'owner',
  Admin: 'admin',
  Bartender: 'bartender',
} as const;
export type VenueRole = (typeof VenueRole)[keyof typeof VenueRole];

export const VenuePermission = {
  RedeemQr: 'qr.redeem',
  Publish: 'content.publish',
  ManageMenuEvents: 'menu.manage',
  ReplyReviews: 'reviews.reply',
  Finance: 'finance.manage',
  Team: 'team.manage',
} as const;
export type VenuePermission = (typeof VenuePermission)[keyof typeof VenuePermission];

export const VENUE_ROLE_PERMISSIONS: Record<VenueRole, readonly VenuePermission[]> = {
  owner: Object.values(VenuePermission),
  admin: ['qr.redeem', 'content.publish', 'menu.manage', 'reviews.reply'],
  bartender: ['qr.redeem', 'content.publish'],
};

/** Роль сотрудника команды Shot в админ-панели. */
export const StaffRole = {
  SuperAdmin: 'superadmin',
  Moderator: 'moderator',
  Support: 'support',
  Finance: 'finance',
} as const;
export type StaffRole = (typeof StaffRole)[keyof typeof StaffRole];

export const VENUE_ROLE_LABEL: Record<VenueRole, string> = { owner: 'Владелец', admin: 'Администратор', bartender: 'Бармен' };
