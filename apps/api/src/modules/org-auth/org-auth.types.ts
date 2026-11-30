import type { VenueRole } from '@shot/shared';
import { z } from 'zod';

export interface OrgJwtPayload {
  typ: 'org';
  sub: string;
  vid: string;
  mid: string;
  role: VenueRole;
}

/** Кто выполняет запрос в кабинете — попадает в ActionLog */
export interface OrgPrincipal {
  accountId: string;
  venueId: string;
  memberId: string;
  role: VenueRole;
}

export const LoginSchema = z.object({
  login: z.string().trim().toLowerCase().min(1, 'Введите логин').max(64),
  password: z.string().min(1, 'Введите пароль').max(128),
  venueId: z.string().max(40).optional(),
});
export type LoginDto = z.infer<typeof LoginSchema>;

export const VerifySchema = z.object({
  challengeId: z.string().uuid('Код истёк, войдите заново'),
  code: z.string().regex(/^\d{6}$/, 'Код — 6 цифр'),
});

export const SwitchVenueSchema = z.object({ venueId: z.string().min(1).max(40) });

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(128),
  newPassword: z.string().min(8, 'Пароль — минимум 8 символов').max(128),
});
