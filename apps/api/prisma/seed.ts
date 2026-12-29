/**
 * Тестовые данные для локальной разработки: pnpm --filter @shot/api db:seed
 * Пароль у всех учёток: shot12345. Код входа владельца — в логе API (строка [SMS]).
 */
import { PrismaClient, type VenueRole } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { newGiftCode, newQrToken } from '../src/modules/gifts/gift-code';
import { localToUtc, utcToLocal } from '../src/common/business-day';
import { translit } from '../src/common/translit';

const prisma = new PrismaClient();
const PASSWORD = 'shot12345';

const venues = [
  { id: 'seed_v1', slug: 'polnoch', name: 'Полночь · Покровка', address: 'Москва, ул. Покровка, 17', capacity: 40, plan: 'pro' as const, formats: ['Коктейльный бар'] },
  { id: 'seed_v2', slug: 'patriki', name: 'Полночь · Патриаршие', address: 'Москва, Малая Бронная, 24', capacity: 30, plan: 'basic' as const, formats: ['Бар'] },
  { id: 'seed_v3', slug: 'teplaya', name: 'Тёплая · Чистые пруды', address: 'Москва, Чистопрудный б-р, 12', capacity: 60, plan: 'basic' as const, formats: ['Клуб'] },
];

/** Точки на карте для тестовых заведений: [широта, долгота] */
const points: Record<string, [number, number]> = {
  seed_v1: [55.7594, 37.6457],
  seed_v2: [55.7633, 37.5945],
  seed_v3: [55.762, 37.6413],
};

const PROFILE = {
  description: 'Коктейльный бар. По пятницам и субботам — диджеи до утра, по четвергам джаз. Фирменный шот «Полночь» с маракуйей и чили.',
  avgCheck: '1 500 – 2 500 ₽',
  features: ['Диджей', 'Живая музыка', 'Танцпол', 'Фейс-контроль', 'Кухня до утра'],
  hours: [
    ['18:00', '02:00'], ['18:00', '02:00'], ['18:00', '02:00'], ['18:00', '03:00'], ['18:00', '06:00'], ['18:00', '06:00'], null,
  ].map((h) => (h ? { open: true, from: h[0]!, to: h[1]! } : { open: false, from: '18:00', to: '00:00' })),
  entranceHint: 'Арка справа от кофейни, дверь в подвал',
  phone: '+7 495 000-17-17',
  link: 'polnoch.bar',
  telegram: 'polnoch_bar',
  instagram: 'polnoch.bar',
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
    await prisma.venue.upsert({ where: { id: v.id }, update: { slug: v.slug, formats: v.formats }, create: { ...v, ...PROFILE, status: 'active' } });
    const [lat, lng] = points[v.id]!;
    await prisma.$executeRaw`UPDATE "Venue" SET location = ST_SetSRID(ST_MakePoint(${lng}::float8, ${lat}::float8), 4326)::geography WHERE id = ${v.id} AND location IS NULL`;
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

  await seedStaff();
  await seedRequisites();
  await seedGifts();
  await seedHistory('seed_v1');
  await seedHistory('seed_v2');
  await seedCheckIns('seed_v1');
  await seedEvents();
  await seedReviews();
  await seedPosts();
  await seedUsers();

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
        refundedAt: status === 'refunded' ? new Date(paidAt.getTime() + 3 * HOUR) : null,
      },
    });
  }

  const waiting = await prisma.gift.findMany({ where: { venueId, status: 'paid' }, select: { code: true }, orderBy: { createdAt: 'desc' } });
  console.log(`Коды ждущих угощений для проверки: ${waiting.map((g) => g.code).join(', ')}`);
}

/** Реквизиты для выплат (тестовые, сходятся по контрольным суммам) */
async function seedRequisites() {
  const base = { inn: '7707083893', ogrn: '1027700132195', bik: '044525225', account: '40702810038000017240', verifiedAt: new Date(), offerAcceptedAt: new Date('2026-09-12T12:00:00Z') };
  for (const [venueId, legalName] of [['seed_v1', 'ООО «Полночь»'], ['seed_v2', 'ООО «Полночь»'], ['seed_v3', 'ООО «Тёплая»']] as const) {
    await prisma.venueRequisites.upsert({ where: { venueId }, update: {}, create: { venueId, legalName, ...base } });
  }
}

/**
 * Продажи за последние 90 дней — чтобы «Финансы» были живыми. Пятница и суббота — пики.
 * Выплаты по ним создаст фоновая задача API в первые секунды после запуска.
 */
async function seedHistory(venueId: string) {
  const tz = 'Europe/Moscow';
  const v = await prisma.venue.findUniqueOrThrow({ where: { id: venueId } });
  if (await prisma.gift.count({ where: { venueId, paidAt: { lt: new Date(Date.now() - 4 * 24 * HOUR) } } })) return;
  let items = await prisma.menuItem.findMany({ where: { venueId }, select: { id: true, price: true } });
  if (!items.length) {
    for (const [i, [title, price, category]] of ([['Негрони', 60_000, 'cocktail'], ['Шот «Полночь»', 30_000, 'shot'], ['Просекко', 55_000, 'wine'], ['Лимонад', 35_000, 'soft']] as const).entries()) {
      await prisma.menuItem.create({ data: { venueId, title, price, category, sort: i } });
    }
    items = await prisma.menuItem.findMany({ where: { venueId }, select: { id: true, price: true } });
  }
  const users = await prisma.user.findMany({ select: { id: true }, take: 16 });
  if (users.length < 2) return;
  const rate = v.plan === 'pro' ? 0.08 : 0.12;

  let seed = venueId === 'seed_v1' ? 7 : 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const today = utcToLocal(new Date(Date.now() - 6 * HOUR), tz).date;
  const rows = [];
  for (let back = 90; back >= 3; back--) {
    const date = new Date(Date.parse(`${today}T00:00:00Z`) - back * 24 * HOUR).toISOString().slice(0, 10);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const n = Math.round((6 + rnd() * 8) * (dow === 5 || dow === 6 ? 2.6 : dow === 4 ? 1.4 : 1) * (venueId === 'seed_v1' ? 1 : 0.5));
    const start = localToUtc(date, '06:00', tz).getTime();
    for (let i = 0; i < n; i++) {
      const item = pick(items);
      const qty = rnd() < 0.2 ? 2 : 1;
      const amount = item.price * qty;
      const paidAt = new Date(start + (12 + rnd() * 8) * HOUR);
      const [from, to] = [pick(users).id, pick(users).id];
      const r = rnd();
      const refund = r < 0.015 ? 'Не забрали вовремя' : r < 0.025 ? 'Позиция закончилась' : null;
      rows.push({
        venueId,
        menuItemId: item.id,
        senderId: from,
        recipientId: to,
        quantity: qty,
        amount,
        commission: Math.round(amount * rate),
        status: refund ? ('refunded' as const) : ('redeemed' as const),
        qrToken: newQrToken(),
        code: String(100000 + Math.floor(rnd() * 900000)),
        createdAt: paidAt,
        paidAt,
        expiresAt: new Date(paidAt.getTime() + 24 * HOUR),
        redeemedAt: refund ? null : new Date(paidAt.getTime() + (5 + rnd() * 60) * MIN),
        refundReason: refund,
        refundedAt: refund ? new Date(paidAt.getTime() + (refund === 'Не забрали вовремя' ? 24 * HOUR : 40 * MIN)) : null,
      });
    }
  }
  await prisma.gift.createMany({ data: rows });
  console.log(`История продаж ${v.name}: ${rows.length} угощений за 90 дней`);
}

/** Чек-ины для «Обзора»: вечер неделю назад целиком, сегодня — до текущего момента, плюс гости «сейчас» */
async function seedCheckIns(venueId: string) {
  if (await prisma.checkIn.count({ where: { venueId, endedAt: null } })) return;
  const tz = 'Europe/Moscow';
  const users = await prisma.user.findMany({ select: { id: true }, take: 16 });
  const now = Date.now();
  const today = utcToLocal(new Date(now - 6 * HOUR), tz).date;
  const week = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 24 * HOUR).toISOString().slice(0, 10);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const rows: { userId: string; venueId: string; startedAt: Date; expiresAt: Date; endedAt: Date | null }[] = [];
  for (const date of [week, today]) {
    const start = localToUtc(date, '18:00', tz).getTime();
    for (let h = 0; h < 10; h++) {
      const n = Math.round(3 + 5 * Math.sin((Math.PI * (h + 0.5)) / 10) * (1 + rnd() * 0.3));
      for (let i = 0; i < n; i++) {
        const startedAt = start + (h + rnd()) * HOUR;
        if (startedAt > now - 5 * MIN) continue;
        const end = startedAt + (1.5 + rnd() * 1.5) * HOUR;
        rows.push({ userId: users[rows.length % users.length]!.id, venueId, startedAt: new Date(startedAt), expiresAt: new Date(startedAt + 3 * HOUR), endedAt: end < now ? new Date(end) : null });
      }
    }
  }
  // Кто сейчас внутри — чтобы карточка «Сейчас в заведении» не была пустой днём
  for (let i = 0; i < 24; i++) {
    const startedAt = now - (10 + rnd() * 80) * MIN;
    rows.push({ userId: users[i % users.length]!.id, venueId, startedAt: new Date(startedAt), expiresAt: new Date(startedAt + 3 * HOUR), endedAt: null });
  }
  await prisma.checkIn.createMany({ data: rows });
}

/** Профили гостей для админки «Пользователи»: ники, уровни, жалобы, предупреждение, блокировка и проверка возраста */
async function seedUsers() {
  if (await prisma.report.count()) return;
  const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
  const devices = ['iPhone 14', 'iPhone 15 Pro', 'Pixel 8', 'Galaxy S23', 'iPhone 13', 'Redmi Note 12'];
  for (const [i, u] of users.entries()) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        nick: u.nick ?? `${translit(u.name) || 'guest'}.${i + 1}`.toLowerCase(),
        level: 3 + ((i * 37) % 300),
        city: 'Москва',
        ageStatus: 'verified',
        authProvider: ['phone', 'apple', 'google'][i % 3]!,
        device: devices[i % devices.length]!,
        lastSeenAt: new Date(Date.now() - (i + 1) * 3 * HOUR),
        createdAt: new Date(Date.now() - (60 - i) * 24 * HOUR),
      },
    });
  }
  const max = users[0]!;
  await prisma.user.update({ where: { id: max.id }, data: { nick: 'night.max', level: 54 } });
  const authors = users.slice(1, 6);
  // Комментарий Максима под публикацией бара — на него жалобы за насилие
  const post = await prisma.post.findFirst({ where: { venueId: 'seed_v1', deletedAt: null }, orderBy: { createdAt: 'desc' } });
  const comment = post ? await prisma.postComment.create({ data: { postId: post.id, userId: max.id, text: 'вот так у нас разбираются с теми кто лезет без очереди 😂', createdAt: new Date(Date.now() - 22 * HOUR) } }) : null;
  const reports: [string, string, string, string | null][] = [
    ...(comment ? ([['comment', comment.id, 'violence', null], ['comment', comment.id, 'violence', null], ['comment', comment.id, 'violence', 'Призывает к драке']] as [string, string, string, string | null][]) : []),
    ['chat', `chat_${max.id}`, 'abuse', 'Оскорбления в личных сообщениях: «ещё раз напишешь — пожалеешь»'],
    ['profile', max.id, 'other', 'Чужое фото в профиле'],
  ];
  for (const [i, [targetType, targetId, reason, comment2]] of reports.entries()) {
    await prisma.report.create({
      data: { authorId: authors[i]!.id, targetType: targetType as 'post', targetId, targetUserId: max.id, reason, comment: comment2, createdAt: new Date(Date.now() - (i + 2) * 5 * HOUR) },
    });
  }
  // Отзыв с оскорблениями — пожаловались гость и само заведение
  const review = await prisma.review.findFirst({ where: { venueId: 'seed_v1', text: { not: null } }, orderBy: { score: 'asc' } });
  if (review) {
    await prisma.report.create({ data: { authorId: authors[0]!.id, targetType: 'review', targetId: review.id, targetUserId: review.userId, targetVenueId: 'seed_v1', reason: 'abuse' } });
    await prisma.report.create({ data: { authorVenueId: 'seed_v1', targetType: 'review', targetId: review.id, targetUserId: review.userId, targetVenueId: 'seed_v1', reason: 'other', comment: 'Гость не был у нас в этот вечер' } });
  }
  // Сторис бара — реклама алкоголя
  const story = await prisma.post.findFirst({ where: { venueId: 'seed_v1', kind: 'story' } });
  if (story) {
    for (const a of authors.slice(2, 4)) await prisma.report.create({ data: { authorId: a.id, targetType: 'post', targetId: story.id, targetVenueId: 'seed_v1', reason: 'other', comment: 'Реклама алкоголя' } });
  }
  const anna = await prisma.staffAccount.findFirst({ where: { role: 'moderator' } });
  await prisma.userSanction.create({ data: { userId: max.id, staffId: anna?.id, kind: 'warning', reason: 'оскорбления', createdAt: new Date(Date.now() - 20 * 24 * HOUR) } });

  await prisma.user.create({ data: { phone: '+79993000001', name: 'Глеб', nick: 'gleb_fast', birthDate: new Date('2007-11-03'), ageStatus: 'pending', authProvider: 'phone', device: 'Pixel 7', city: 'Москва' } });
  const spam = await prisma.user.create({
    data: { phone: '+79993000002', name: 'spam_bar', nick: 'spam_bar', birthDate: new Date('1995-01-01'), level: 2, ageStatus: 'verified', bannedAt: new Date(Date.now() - 2 * 24 * HOUR), bannedUntil: new Date(Date.now() + 5 * 24 * HOUR), banReason: 'спам', createdAt: new Date(Date.now() - 4 * 24 * HOUR) },
  });
  // Одна рассылка в личку — много жалоб на неё
  for (let i = 0; i < 14; i++) {
    await prisma.report.create({ data: { authorId: users[(i % (users.length - 1)) + 1]!.id, targetType: 'chat', targetId: `chat_${spam.id}`, targetUserId: spam.id, reason: 'spam', comment: 'Рассылает рекламу бара в личку' } });
  }
  await prisma.userSanction.create({ data: { userId: spam.id, staffId: anna?.id, kind: 'ban', reason: 'спам', until: new Date(Date.now() + 5 * 24 * HOUR) } });
}

/** Афиша «Полночь · Покровка»: даты считаются от сегодняшнего дня */
async function seedEvents() {
  const venueId = 'seed_v1';
  if (await prisma.event.count({ where: { venueId } })) return;
  const tz = 'Europe/Moscow';
  const day = (offset: number) => utcToLocal(new Date(Date.now() + offset * 86_400_000), tz).date;

  type Row = [title: string, dayOffset: number, start: string, end: string, entry: 'free' | 'paid' | 'deposit', price: number | null, status: 'published' | 'draft', going: number, description: string];
  const rows: Row[] = [
    ['Ночной джаз-сет', 0, '23:00', '02:00', 'free', null, 'published', 12, 'Трио играет стандарты и немного своего. Столы не бронируем — приходите к 22:30, чтобы занять место у сцены.'],
    ['DJ Nikolaev — house до утра', 4, '23:00', '06:00', 'paid', 50_000, 'published', 16, 'Пятничный house-сет. После 02:00 — только по фейс-контролю.'],
    ['Мастер-класс по негрони', 10, '19:00', '21:00', 'deposit', 150_000, 'published', 6, 'Главный бармен покажет три вариации негрони.'],
    ['Караоке-баттл', -3, '21:00', '03:00', 'free', null, 'published', 9, ''],
    ['Хэллоуин в подвале', -30, '22:00', '06:00', 'paid', 70_000, 'published', 14, ''],
    ['Рождественский квиз', 24, '20:00', '23:00', 'free', null, 'draft', 0, 'Шесть раундов, команды до 6 человек.'],
  ];
  const users = await prisma.user.findMany({ select: { id: true }, take: 16 });

  for (const [title, offset, start, end, entry, entryPrice, status, going, description] of rows) {
    const date = day(offset);
    const startsAt = localToUtc(date, start, tz);
    let endsAt = localToUtc(date, end, tz);
    if (endsAt <= startsAt) endsAt = new Date(endsAt.getTime() + 86_400_000);
    await prisma.event.create({
      data: {
        venueId, title, description: description || null, startsAt, endsAt, entry, entryPrice, status,
        views: going * 37,
        going: { create: users.slice(0, going).map((u) => ({ userId: u.id })) },
      },
    });
  }
}

/** Отзывы «Полночь · Покровка»: у каждого — свой чек-ин, как в продукте */
async function seedReviews() {
  const venueId = 'seed_v1';
  if (await prisma.review.count({ where: { venueId } })) return;
  const owner = await prisma.venueMember.findFirstOrThrow({ where: { venueId, account: { login: 'nikita.polnoch' } } });
  const now = Date.now();

  type Row = [name: string, score: number, hoursAgo: number, text: string | null, reply?: [string, number]];
  const rows: Row[] = [
    ['Дмитрий Козлов', 7, 9, 'Атмосфера супер, музыка отличная. Но после полуночи заказ у бара ждали минут 20 — бармен был один на весь зал.'],
    ['Лера Миронова', 10, 26, 'Лучший негрони на Покровке. Подружке подарила шот через приложение — бармен выдал по QR за секунду.', ['Лера, спасибо! Ждём вас обеих на джаз в понедельник 🖤', 4]],
    ['Олег Смирнов', 3, 72, 'На караоке-баттле было не протолкнуться, микрофон заедал весь вечер.'],
    ['Ника Романова', 9, 140, 'Уютно, вежливый персонал, удобно, что видно заполненность заранее — пришли, когда было не HOT, и сразу сели.', ['Спасибо, Ника! Рады, что заполненность пригодилась.', 6]],
  ];
  // ещё отзывы постарше, чтобы было из чего считать рейтинг и распределение
  const scores = [10, 9, 9, 8, 10, 7, 9, 6, 10, 8, 9, 5, 10, 8, 2, 9, 7, 10, 9, 8, 4, 10, 9, 8, 7, 9, 10, 6, 9, 8];
  scores.forEach((s, i) => rows.push([`Гость ${i + 1}`, s, 24 * (8 + i * 2), null, s >= 8 ? ['Спасибо, что заглянули!', 3 + (i % 10)] : undefined]));

  for (const [i, [name, score, hoursAgo, text, reply]] of rows.entries()) {
    const user = await prisma.user.upsert({
      where: { phone: `+7999200${String(i).padStart(4, '0')}` },
      update: {},
      create: { phone: `+7999200${String(i).padStart(4, '0')}`, name, birthDate: new Date('1997-03-02') },
    });
    const visitAt = new Date(now - (hoursAgo + 6) * 3600_000);
    const checkIn = await prisma.checkIn.create({
      data: { userId: user.id, venueId, startedAt: visitAt, expiresAt: new Date(visitAt.getTime() + 3 * 3600_000), endedAt: new Date(visitAt.getTime() + 3 * 3600_000) },
    });
    const createdAt = new Date(now - hoursAgo * 3600_000);
    await prisma.review.create({
      data: {
        venueId, userId: user.id, checkInId: checkIn.id, score, text, createdAt,
        ...(reply && { replyText: reply[0], repliedAt: new Date(createdAt.getTime() + reply[1] * 3600_000), repliedById: owner.id }),
      },
    });
  }
}

/** Посты и сторис без файлов: в кабинете вместо картинок будут градиенты */
async function seedPosts() {
  const venueId = 'seed_v1';
  if (await prisma.post.count({ where: { venueId } })) return;
  const lena = await prisma.venueMember.findFirstOrThrow({ where: { venueId, account: { login: 'lena.polnoch' } } });
  const olga = await prisma.venueMember.findFirstOrThrow({ where: { venueId, account: { login: 'olga.polnoch' } } });
  const users = await prisma.user.findMany({ select: { id: true }, take: 40 });
  const now = Date.now();

  type Row = [caption: string, video: boolean, dur: number | null, views: number, likes: number, hoursAgo: number, author: string];
  const rows: Row[] = [
    ['Пятница, 01:30. Танцпол не остывает 🔥', true, 24, 4200, 31, 12, lena.id],
    ['Новый сезонный коктейль — «Покровская груша»', false, null, 2900, 25, 30, olga.id],
    ['Трио на саундчеке', true, 41, 2100, 19, 60, lena.id],
    ['Караоке-баттл: финал', true, 62, 3600, 28, 90, lena.id],
    ['Бар готов к вечеру', false, null, 1400, 10, 120, olga.id],
    ['Фирменный шот «Полночь»', false, null, 5300, 38, 170, olga.id],
    ['Ночь хауса — как это было', true, 35, 3000, 22, 220, lena.id],
    ['Новые столы у окна', false, null, 980, 6, 260, olga.id],
    ['Хэллоуин в подвале', false, null, 6800, 40, 720, lena.id],
  ];
  const comments = ['это лучший бар на Покровке', 'в пятницу снова ждём такой сет!', 'где взять такой коктейль?', '🔥🔥🔥'];

  for (const [i, [caption, video, dur, views, likes, hoursAgo, authorId]] of rows.entries()) {
    const createdAt = new Date(now - hoursAgo * 3600_000);
    await prisma.post.create({
      data: {
        venueId, authorId, caption, mediaType: video ? 'video' : 'photo', mediaKey: `venues/${venueId}/post/seed-${i}.jpg`,
        durationSec: dur, views, createdAt,
        likes: { create: users.slice(0, Math.min(likes, users.length)).map((u) => ({ userId: u.id, createdAt })) },
        viewers: { create: users.slice(0, 12).map((u) => ({ userId: u.id, viewedAt: createdAt })) },
        comments: { create: comments.slice(0, (i % 4) + 1).map((text, j) => ({ userId: users[j]!.id, text, createdAt: new Date(createdAt.getTime() + (j + 1) * 600_000) })) },
      },
    });
  }
  for (const [i, [views, hoursAgo]] of [[1100, 20], [860, 17], [540, 9], [210, 2]].entries()) {
    const createdAt = new Date(now - hoursAgo! * 3600_000);
    await prisma.post.create({
      data: { venueId, authorId: lena.id, kind: 'story', mediaKey: `venues/${venueId}/story/seed-${i}.jpg`, views: views!, createdAt, expiresAt: new Date(createdAt.getTime() + 24 * 3600_000) },
    });
  }
}

/** Команда Shot: суперадмин для входа в админку. 2FA привяжется при первом входе */
async function seedStaff() {
  const passwordHash = await hash(PASSWORD);
  for (const [email, name, role] of [
    ['admin@shot-app.ru', 'Аня Ким', 'superadmin'],
    ['moderator@shot-app.ru', 'Олег Ли', 'moderator'],
    ['support@shot-app.ru', 'Ира Ветрова', 'support'],
  ] as const) {
    await prisma.staffAccount.upsert({ where: { email }, update: {}, create: { email, name, role, passwordHash } });
  }
  console.log(`Админка: admin@shot-app.ru / ${PASSWORD} (при первом входе — привязка аутентификатора)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
