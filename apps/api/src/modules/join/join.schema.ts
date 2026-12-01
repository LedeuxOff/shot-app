import { JOIN_STEPS, MENU_CATEGORIES, UPLOAD_TYPES, UPLOAD_MAX_BYTES } from '@shot/shared';
import { z } from 'zod';

const str = (max: number) => z.string().max(max).default('');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Черновик проверяем мягко (поля могут быть пустыми), строго — при отправке через stepErrors */
export const ApplicationDataSchema = z.object({
  company: z.object({ inn: str(12), ogrn: str(15), legalName: str(200), ownerName: str(100), email: str(120) }),
  venue: z.object({
    name: str(60),
    capacity: z.number().int().min(0).max(5000).nullable(),
    formats: z.array(z.string().max(40)).max(10),
    address: str(300),
    location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().default(null),
    hours: z.array(z.object({ open: z.boolean(), from: time, to: time })).length(7),
    phone: str(30),
    link: str(120),
    coverKey: z.string().max(200).nullable(),
    logoKey: z.string().max(200).nullable(),
  }),
  payout: z.object({ recipient: str(200), bik: str(9), account: str(20), offerAccepted: z.boolean() }),
  menu: z
    .array(z.object({ title: z.string().max(80), price: z.number().int().min(0).max(10_000_000), category: z.enum(MENU_CATEGORIES) }))
    .max(30),
});

export const SaveSchema = z.object({ step: z.enum(JOIN_STEPS), data: ApplicationDataSchema });

export const UploadSchema = z.object({
  kind: z.enum(['cover', 'logo']),
  contentType: z.enum(UPLOAD_TYPES, { message: 'Подойдут JPG, PNG или WebP' }),
  size: z.number().int().min(1).max(UPLOAD_MAX_BYTES),
});
