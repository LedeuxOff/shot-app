/**
 * Накрутка гостей для проверки HOT и «Сейчас здесь» (только локально).
 *
 *   pnpm --filter @shot/api db:crowd                      — в «Полночь · Покровка» до HOT
 *   pnpm --filter @shot/api db:crowd seed_v3 50           — 50 гостей в заведение seed_v3
 *   pnpm --filter @shot/api db:crowd seed_v1 30 +79991234567 — и 3 из них — твои друзья (взаимная подписка)
 *   pnpm --filter @shot/api db:crowd clear                — убрать всех накрученных
 *
 * Гости — с телефонами +7999900xxxx; отметки живут 6 часов.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const PREFIX = '+7999900';
const NAMES = ['Аня', 'Макс', 'Лера', 'Дима', 'Катя', 'Артём', 'Соня', 'Илья', 'Маша', 'Егор', 'Полина', 'Кирилл', 'Вика', 'Никита', 'Даша', 'Лёша', 'Алиса', 'Гоша', 'Ника', 'Миша'];

async function clear() {
  const users = await prisma.user.findMany({ where: { phone: { startsWith: PREFIX } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.checkIn.updateMany({ where: { userId: { in: ids }, endedAt: null }, data: { endedAt: new Date() } });
  await prisma.userFollow.deleteMany({ where: { OR: [{ followerId: { in: ids } }, { followeeId: { in: ids } }] } });
  console.log(`Отметки сняты: ${ids.length} накрученных гостей ушли из заведений`);
}

async function main() {
  const [arg1, arg2, arg3] = process.argv.slice(2);
  if (arg1 === 'clear') return clear();

  const venueId = arg1 || 'seed_v1';
  const venue = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true, name: true, capacity: true } });
  if (!venue) throw new Error(`Заведение ${venueId} не найдено`);
  const settings = await prisma.platformSettings.findUnique({ where: { id: 1 } });
  const threshold = Number((settings?.values as { hotThreshold?: number } | null)?.hotThreshold ?? 0.8);
  const count = arg2 ? Number(arg2) : Math.ceil(venue.capacity * threshold) + 2;

  const now = Date.now();
  const expiresAt = new Date(now + 6 * 3600_000);
  const guests: string[] = [];
  for (let i = 0; i < count; i++) {
    const phone = `${PREFIX}${String(i).padStart(4, '0')}`;
    const name = NAMES[i % NAMES.length]!;
    const year = 1995 + (i % 10);
    // каждый пятый скрывает отметку, каждый седьмой — только для подписчиков
    const checkInVisibility = i % 5 === 4 ? 'nobody' : i % 7 === 6 ? 'followers' : 'everyone';
    const u = await prisma.user.upsert({
      where: { phone },
      update: { checkInVisibility },
      create: { phone, name, birthDate: new Date(Date.UTC(year, i % 12, 1 + (i % 27))), checkInVisibility },
      select: { id: true },
    });
    // гость может быть только в одном месте
    await prisma.checkIn.updateMany({ where: { userId: u.id, endedAt: null }, data: { endedAt: new Date() } });
    await prisma.checkIn.create({ data: { userId: u.id, venueId: venue.id, startedAt: new Date(now - (i % 90) * 60_000), expiresAt } });
    guests.push(u.id);
  }

  if (arg3) {
    const me = await prisma.user.findUnique({ where: { phone: arg3 }, select: { id: true } });
    if (!me) throw new Error(`Гость с телефоном ${arg3} не найден`);
    for (const id of guests.slice(0, 3)) {
      for (const [followerId, followeeId] of [[me.id, id], [id, me.id]] as const) {
        await prisma.userFollow.upsert({ where: { followerId_followeeId: { followerId, followeeId } }, create: { followerId, followeeId }, update: {} });
      }
    }
    console.log('3 гостя — твои друзья');
  }

  const hot = count >= Math.ceil(venue.capacity * threshold);
  console.log(`«${venue.name}»: здесь ${count} из ${venue.capacity}${hot ? ' — HOT 🔥' : ` — до HOT нужно ${Math.ceil(venue.capacity * threshold)}`}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
