import { randomBytes, randomInt } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/** Токен для QR — неугадываемый */
export const newQrToken = () => randomBytes(18).toString('base64url');

/** 6 цифр для ручного ввода; уникальны среди неистёкших угощений заведения */
export async function newGiftCode(prisma: Pick<PrismaClient, 'gift'>, venueId: string): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const busy = await prisma.gift.findFirst({
      where: { venueId, code, status: { in: ['pending_payment', 'paid'] }, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!busy) return code;
  }
  throw new Error('Не удалось подобрать свободный код угощения');
}
