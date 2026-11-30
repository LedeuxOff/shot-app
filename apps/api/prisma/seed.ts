/**
 * Тестовые данные для локальной разработки: pnpm --filter @shot/api db:seed
 * Пароль у всех учёток: shot12345. Код входа владельца — в логе API (строка [SMS]).
 */
import { PrismaClient, type VenueRole } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { newGiftCode, newQrToken } from '../src/modules/gifts/gift-code';

const prisma = new PrismaClient();
const PASSWORD = 'shot12345';

const venues = [
  { id: 'seed_v1', slug: 'polnoch', name: 'Полночь · Покровка', address: 'Москва, ул. Покровка, 17', capacity: 40, plan: 'pro' as const },
  { id: 'seed_v2', slug: 'patriki', name: 'Полночь · Патриаршие', address: 'Москва, Малая Бронная, 24', capacity: 30, plan: 'basic' as const },
  { id: 'seed_v3', slug: 'teplaya', name: 'Тёплая · Чистые пруды', address: 'Москва, Чистопрудный б-р, 12', capacity: 60, plan: 'basic' as const },
];

const PROFILE = {
  description: 'Коктейльный бар. По пятницам и субботам — диджеи до утра, по четвергам джаз. Фирменный шот «Полночь» с маракуйей и чили.',
  avgCheck: '1 500 – 2 500 ₽',
  features: ['Диджей', 'Живая музыка', 'Танцпол', 'Фейс-контроль', 'Кухня до утра'],
  hours: [
    ['18:00', '02:00'], ['18:00', '02:00'], ['18:00', '02:00'], ['18:00', '03:00'], ['18:00', '06:00'], ['18:00', '06:00'], null,
  ].map((h) => (h ? { open: true, from: h[0]!, to: h[1]! } : { open: false, from: '18:00', to: '00:00' })),
  entranceHint: 'Арка справа от кофейни, дверь в подвал',
  phone: '+7 495 000-17-17',
  link: 't.me/polnoch_bar',
};

const accounts: { login: string; name: string; phone?: string; mustChangePassword: boolean; roles: [string, VenueRole][] }[] = [
  { login: 'nikita.polnoch', name: 'Никита Водеников', phone: '+79990000001', mustChangePassword: false, roles: [['seed_v1', 'owner'], ['seed_v2', 'owner']] },
  { login: 'olga.polnoch', name: 'Ольга Смирнова', mustChangePassword: false, roles: [['seed_v1', 'admin']] },
  { login: 'lena.polnoch', name: 'Лена Котова', mustChangePassword: true, roles: [['seed_v1', 'bartender']] },
  { login: 'anna.teplaya', name: 'Анна Белова', phone: '+79990000002', mustChangePassword: false, roles: [['seed_v3', 'owner']] },
];

async function main() {
  const passwordHash = await hash(PASSWORD);

  for (const v of venues) {
    await prisma.venue.upsert({ where: { id: v.id }, update: { slug: v.slug }, create: { ...v, ...PROFILE, status: 'active' } });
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

  await seedGifts();

  console.log(`Seed готов. Логины: ${accounts.map((a) => a.login).join(', ')} · пароль: ${PASSWORD}`);
}

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Меню, гости и угощения для «Полночь · Покровка» — чтобы раздел «Угощения и QR» был живым */
async function seedGifts() {
  const venueId = 'seed_v1';
  if (await prisma.gift.count({ where: { venueId } })) return;

  const menu = [
    ['Негрони', 65_000, 'cocktail', '120 мл', 'Джин, кампари, красный вермут. Классика, горько-сладкий.', true],
    ['Апероль-шприц', 70_000, 'cocktail', '250 мл', 'Апероль, просекко, содовая и долька апельсина.', true],
    ['Эспрессо-мартини', 75_000, 'cocktail', '120 мл', 'Водка, свежий эспрессо и кофейный ликёр.', true],
    ['Маргарита', 69_000, 'cocktail', '150 мл', 'Текила, трипл-сек, лайм, солёный край.', true],
    ['Шот «Полночь»', 30_000, 'shot', '40 мл', 'Фирменный шот бара: ром, маракуйя, перец чили.', true],
    ['Текила', 35_000, 'shot', '40 мл', 'С лаймом и солью.', true],
    ['Б-52', 40_000, 'shot', '50 мл', 'Слоистый горящий шот.', false],
    ['Мохито б/а', 45_000, 'soft', '300 мл', 'Лайм, мята, тростниковый сахар, содовая.', true],
    ['Домашний лимонад', 35_000, 'soft', '400 мл', 'Лимон, розмарин, мёд.', true],
    ['Лагер', 42_000, 'wine', '0,5 л', 'Разливное светлое.', false],
    ['Просекко', 60_000, 'wine', 'бокал 150 мл', 'Сухое игристое, Италия.', true],
  ] as const;
  const items = new Map<string, string>();
  for (const [i, [title, price, category, volume, description, available]] of menu.entries()) {
    const item = await prisma.menuItem.create({ data: { venueId, title, price, category, volume, description, available, sort: i } });
    items.set(title, item.id);
  }

  const names = ['Макс', 'Аня', 'Кирилл', 'Лера', 'Тимур', 'Катя', 'Оля', 'Влад', 'Саша', 'Ника', 'Гоша', 'Дина', 'Ира', 'Паша', 'Лёша', 'Маша'];
  const users = new Map<string, string>();
  for (const [i, name] of names.entries()) {
    const user = await prisma.user.upsert({
      where: { phone: `+7999100${String(i).padStart(4, '0')}` },
      update: {},
      create: { phone: `+7999100${String(i).padStart(4, '0')}`, name, birthDate: new Date('1998-05-12') },
    });
    users.set(name, user.id);
  }

  const lena = await prisma.venueMember.findFirstOrThrow({ where: { venueId, account: { login: 'lena.polnoch' } } });
  const olga = await prisma.venueMember.findFirstOrThrow({ where: { venueId, account: { login: 'olga.polnoch' } } });

  type Row = [ago: number, item: string, qty: number, from: string, to: string, state: 'paid' | 'redeemed' | 'expired' | 'refunded', redeemedAfter?: number, by?: string, reason?: string];
  const rows: Row[] = [
    [6 * MIN, 'Негрони', 1, 'Макс', 'Аня', 'paid'],
    [12 * MIN, 'Шот «Полночь»', 2, 'Кирилл', 'Лера', 'redeemed', 2 * MIN, lena.id],
    [28 * MIN, 'Негрони', 1, 'Аня', 'Макс', 'redeemed', 5 * MIN, lena.id],
    [45 * MIN, 'Апероль-шприц', 1, 'Тимур', 'Катя', 'paid'],
    [56 * MIN, 'Домашний лимонад', 1, 'Оля', 'Влад', 'redeemed', 14 * MIN, olga.id],
    [2 * HOUR, 'Эспрессо-мартини', 1, 'Саша', 'Ника', 'paid'],
    [20 * HOUR, 'Текила', 3, 'Гоша', 'Дина', 'paid'],
    [50 * HOUR, 'Маргарита', 1, 'Ира', 'Паша', 'expired'],
    [74 * HOUR, 'Просекко', 1, 'Лёша', 'Маша', 'refunded', undefined, undefined, 'Позиция закончилась'],
  ];

  // Фиксированные коды, чтобы удобно тестировать ручной ввод
  const codes = ['482917', '111222', '333444', '555666', '777888', '120034', '909090', '246810', '135791'];
  const now = Date.now();
  for (const [index, [ago, title, qty, from, to, status, redeemedAfter, by, reason]] of rows.entries()) {
    const price = menu.find(([t]) => t === title)![1];
    const amount = price * qty;
    const paidAt = new Date(now - ago);
    await prisma.gift.create({
      data: {
        venueId,
        menuItemId: items.get(title)!,
        senderId: users.get(from)!,
        recipientId: users.get(to)!,
        quantity: qty,
        amount,
        commission: Math.round(amount * 0.08),
        status,
        qrToken: newQrToken(),
        code: codes[index] ?? (await newGiftCode(prisma, venueId)),
        createdAt: paidAt,
        paidAt,
        expiresAt: new Date(paidAt.getTime() + 24 * HOUR),
        redeemedAt: redeemedAfter ? new Date(paidAt.getTime() + redeemedAfter) : null,
        redeemedById: by ?? null,
        refundReason: reason ?? null,
      },
    });
  }

  const waiting = await prisma.gift.findMany({ where: { venueId, status: 'paid' }, select: { code: true }, orderBy: { createdAt: 'desc' } });
  console.log(`Коды ждущих угощений для проверки: ${waiting.map((g) => g.code).join(', ')}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
