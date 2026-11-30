/**
 * Тестовые данные для локальной разработки: pnpm --filter @shot/api db:seed
 * Пароль у всех учёток: shot12345. Код входа владельца — в логе API (строка [SMS]).
 */
import { PrismaClient, type VenueRole } from '@prisma/client';
import { hash } from '@node-rs/argon2';

const prisma = new PrismaClient();
const PASSWORD = 'shot12345';

const venues = [
  { id: 'seed_v1', name: 'Полночь · Покровка', address: 'Москва, ул. Покровка, 17', capacity: 40, plan: 'pro' as const },
  { id: 'seed_v2', name: 'Полночь · Патриаршие', address: 'Москва, Малая Бронная, 24', capacity: 30, plan: 'basic' as const },
  { id: 'seed_v3', name: 'Тёплая · Чистые пруды', address: 'Москва, Чистопрудный б-р, 12', capacity: 60, plan: 'basic' as const },
];

const accounts: { login: string; name: string; phone?: string; mustChangePassword: boolean; roles: [string, VenueRole][] }[] = [
  { login: 'nikita.polnoch', name: 'Никита Водеников', phone: '+79990000001', mustChangePassword: false, roles: [['seed_v1', 'owner'], ['seed_v2', 'owner']] },
  { login: 'olga.polnoch', name: 'Ольга Смирнова', mustChangePassword: false, roles: [['seed_v1', 'admin']] },
  { login: 'lena.polnoch', name: 'Лена Котова', mustChangePassword: true, roles: [['seed_v1', 'bartender']] },
  { login: 'anna.teplaya', name: 'Анна Белова', phone: '+79990000002', mustChangePassword: false, roles: [['seed_v3', 'owner']] },
];

async function main() {
  const passwordHash = await hash(PASSWORD);

  for (const v of venues) {
    await prisma.venue.upsert({ where: { id: v.id }, update: {}, create: { ...v, status: 'active' } });
  }

  for (const a of accounts) {
    const account = await prisma.orgAccount.upsert({
      where: { login: a.login },
      update: {},
      create: { login: a.login, name: a.name, phone: a.phone, mustChangePassword: a.mustChangePassword, passwordHash },
    });
    for (const [venueId, role] of a.roles) {
      await prisma.venueMember.upsert({
        where: { accountId_venueId: { accountId: account.id, venueId } },
        update: { role },
        create: { accountId: account.id, venueId, role },
      });
    }
  }

  console.log(`Seed готов. Логины: ${accounts.map((a) => a.login).join(', ')} · пароль: ${PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
