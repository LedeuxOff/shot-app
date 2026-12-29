import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { formatRub, type AdminOverviewData, type AdminRange } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDay } from '../../common/business-day';

const DAY = 86_400_000;
const TZ = 'Europe/Moscow';
/** Заявка ждёт дольше суток — нарушен срок ответа */
const SLA_MS = DAY;

/** Человеческая строка журнала команды */
function describe(action: string, meta: Record<string, unknown> | null): string {
  const m = meta ?? {};
  const s = (k: string) => (typeof m[k] === 'string' || typeof m[k] === 'number' ? String(m[k]) : '');
  const rub = (k: string) => (typeof m[k] === 'number' ? formatRub(m[k] as number) : '');
  const map: Record<string, string> = {
    'application.approve': `одобрил(а) заявку и создал(а) аккаунт ${s('login')}`,
    'application.reject': `отклонил(а) заявку${s('reason') ? ` · ${s('reason')}` : ''}`,
    'application.rework': 'вернул(а) заявку на доработку',
    'application.take': 'взял(а) заявку в работу',
    'application.checks': 'отметил(а) проверки по заявке',
    'venue.block': 'приостановил(а) заведение',
    'venue.unblock': 'вернул(а) заведение',
    'venue.ban': `заблокировал(а) заведение${typeof m.refunded === 'number' && m.refunded ? ` · ${s('refunded')} угощ. возвращено` : ''}`,
    'venue.unban': 'разблокировал(а) заведение',
    'venue.plan': s('plan') === 'pro' ? 'выдал(а) заведению Shot Pro' : 'перевёл(а) заведение на базовый тариф',
    'venue.note': 'оставил(а) заметку о заведении',
    'override.set': `задал(а) индивидуальные условия${s('venue') ? ` «${s('venue')}»` : ''}`,
    'override.remove': `убрал(а) индивидуальные условия${s('venue') ? ` «${s('venue')}»` : ''}`,
    'user.ban': `заблокировал(а) пользователя${s('days') ? ` на ${s('days')} дн.` : ''}`,
    'user.unban': 'разблокировал(а) пользователя',
    'user.warn': 'вынес(ла) предупреждение пользователю',
    'user.phone_view': 'посмотрел(а) телефон пользователя',
    'moderation.keep': 'оставил(а) контент по жалобам',
    'moderation.remove': `удалил(а) контент по ${s('reports') || 'нескольким'} жалобам`,
    'moderation.remove_ban': 'удалил(а) контент и заблокировал(а) автора',
    'moderation.escalate': 'передал(а) жалобу старшему',
    'moderation.undo': 'отменил(а) решение по жалобе',
    'moderation.post_hide': 'скрыл(а) публикацию',
    'moderation.post_restore': 'вернул(а) публикацию',
    'money.refund': `оформил(а) ручной возврат ${rub('amount')}`,
    'money.payout_retry': `повторил(а) выплату ${rub('amount')}`,
    'subscription.extend': `продлил(а) Shot Pro бесплатно на ${s('days')} дн.`,
    'subscription.refund': `вернул(а) оплату Shot Pro ${rub('amount')}`,
    'subscription.cancel': 'отменил(а) автопродление Shot Pro',
    'settings.update': 'изменил(а) настройки платформы',
    'rating.update': 'изменил(а) правила рейтинга — с 06:00',
    'push.plan': `запланировал(а) рассылку «${s('title')}» · ${s('audience')}`,
    'push.draft': `сохранил(а) черновик рассылки «${s('title')}»`,
    'push.cancel': 'отменил(а) рассылку',
    'promotion.create': `запустил(а) продвижение${s('venue') ? ` «${s('venue')}»` : ''}${typeof m.budget === 'number' ? ` · ${rub('budget')}` : ''}`,
    'promotion.pause': `поставил(а) на паузу продвижение${s('venue') ? ` «${s('venue')}»` : ''}`,
    'promotion.on': `возобновил(а) продвижение${s('venue') ? ` «${s('venue')}»` : ''}`,
    'promotion.cancel': `остановил(а) продвижение${s('venue') ? ` «${s('venue')}»` : ''}`,
    'promo.create': `создал(а) промокод ${s('code')}${s('what') ? ` · ${s('what')}` : ''}`,
    'promo.on': `включил(а) промокод ${s('code')}`,
    'promo.off': `выключил(а) промокод ${s('code')}`,
    'team.create': `добавил(а) в команду ${s('name')}${s('role') ? ` · ${s('role')}` : ''}`,
    'team.update': `изменил(а) сотрудника ${s('name')}${s('role') ? ` · роль «${s('role')}»` : ''}`,
    'team.disable': `отключил(а) доступ ${s('name')}`,
    'team.enable': `вернул(а) доступ ${s('name')}`,
    'team.resetPassword': `сбросил(а) пароль ${s('name')}`,
    'team.reset2fa': `сбросил(а) 2FA ${s('name')}`,
  };
  return map[action] ?? action;
}

/** Ссылка на объект из журнала */
function hrefFor(type: string | null, id: string | null): string | null {
  if (!type || !id) return null;
  return { venue: `/venues/${id}`, user: `/users/${id}`, application: `/applications/${id}`, report: '/moderation', gift: '/money', payout: '/money?tab=payout', staff: '/team', promo: '/codes', push: '/push' }[type] ?? null;
}

@Injectable()
export class AdminOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async get(range: AdminRange): Promise<AdminOverviewData> {
    const now = new Date();
    const today = businessDay(now, TZ).start;
    const from = range === 'today' ? today : new Date(today.getTime() - (range === 'week' ? 6 : 29) * DAY);
    const span = now.getTime() - from.getTime();
    // сравниваем с таким же отрезком неделю/период назад
    const prevFrom = new Date(from.getTime() - (range === 'today' ? 7 * DAY : span)), prevTo = new Date(prevFrom.getTime() + span);
    const chartFrom = new Date(today.getTime() - 13 * DAY);

    const [usersTotal, usersAdded, checkIns, checkInsPrev, sales, venuesActive, venuesAdded, venuesSuspended, appsNew, appsOverdue, reportsOpen, reportCases, payoutsFailed, subsFailed, chartRows, log] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { createdAt: { gte: from } } }),
        this.prisma.checkIn.count({ where: { startedAt: { gte: from } } }),
        this.prisma.checkIn.count({ where: { startedAt: { gte: prevFrom, lt: prevTo } } }),
        this.prisma.gift.aggregate({ where: { paidAt: { gte: from } }, _sum: { amount: true, commission: true } }),
        this.prisma.venue.count({ where: { status: 'active' } }),
        this.prisma.venue.count({ where: { createdAt: { gte: from } } }),
        this.prisma.venue.count({ where: { status: { in: ['blocked', 'banned'] } } }),
        this.prisma.venueApplication.count({ where: { status: 'submitted' } }),
        this.prisma.venueApplication.count({ where: { status: 'submitted', submittedAt: { lt: new Date(now.getTime() - SLA_MS) } } }),
        this.prisma.report.count({ where: { status: 'open' } }),
        this.prisma.report.groupBy({ by: ['targetType', 'targetId'], where: { status: 'open' }, _count: { _all: true }, orderBy: { _count: { targetId: 'desc' } }, take: 200 }),
        this.prisma.payout.count({ where: { status: 'failed' } }),
        this.prisma.venueSubscription.count({ where: { status: 'past_due' } }),
        this.prisma.$queryRaw<{ d: Date; c: bigint; g: bigint }[]>`
          SELECT d, SUM(c) c, SUM(g) g FROM (
            SELECT date_trunc('day', ("startedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ} - interval '6 hours') d, 1 c, 0 g FROM "CheckIn" WHERE "startedAt" >= ${chartFrom}
            UNION ALL
            SELECT date_trunc('day', ("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${TZ} - interval '6 hours') d, 0 c, 1 g FROM "Gift" WHERE "paidAt" >= ${chartFrom}
          ) t GROUP BY d`,
        this.prisma.staffActionLog.findMany({
          where: { action: { notIn: ['auth.login', 'auth.enroll', 'auth.password', 'user.phone_view'] } },
          include: { staff: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 8,
        }),
      ]);

    const byDay = new Map(chartRows.map((r) => [r.d.toISOString().slice(0, 10), r]));
    const chart = Array.from({ length: 14 }, (_, i) => {
      const date = new Date(chartFrom.getTime() + i * DAY + 12 * 3600_000).toISOString().slice(0, 10);
      const r = byDay.get(date);
      return { date, checkIns: Number(r?.c ?? 0), gifts: Number(r?.g ?? 0) };
    });

    const alerts: AdminOverviewData['alerts'] = [];
    if (appsOverdue) {
      const oldest = await this.prisma.venueApplication.findFirst({ where: { status: 'submitted' }, orderBy: { submittedAt: 'asc' }, select: { id: true, data: true, submittedAt: true, assigneeId: true } });
      const name = ((oldest?.data as Prisma.JsonObject | undefined)?.venue as Prisma.JsonObject | undefined)?.name;
      const h = oldest?.submittedAt ? Math.floor((now.getTime() - oldest.submittedAt.getTime()) / 3600_000) : 24;
      alerts.push({ text: `Заявка${typeof name === 'string' ? ` «${name}»` : ''} ждёт ${h} ч`, sub: `Срок ответа 24 ч${oldest?.assigneeId ? '' : ' · никто не взял'}${appsOverdue > 1 ? ` · всего просрочено ${appsOverdue}` : ''}`, href: oldest ? `/applications/${oldest.id}` : '/applications', tone: 'bad' });
    }
    const top = reportCases[0];
    if (top && top._count._all >= 3) alerts.push({ text: `${top._count._all} жалоб на один ${{ post: 'пост', comment: 'комментарий', review: 'отзыв', chat: 'чат', profile: 'профиль', story: 'сторис', venue: 'заведение' }[top.targetType as string] ?? 'объект'}`, sub: 'Разберите в «Модерации» первым', href: '/moderation', tone: 'bad' });
    if (payoutsFailed) alerts.push({ text: `${payoutsFailed} ${payoutsFailed === 1 ? 'выплата не прошла' : 'выплат не прошло'}`, sub: 'Проверьте реквизиты и повторите', href: '/money?tab=payout', tone: 'warn' });
    if (subsFailed) alerts.push({ text: `Shot Pro: ${subsFailed} ${subsFailed === 1 ? 'списание не прошло' : 'списаний не прошло'}`, sub: `Pro держим ещё ${3} дня, повторяем раз в сутки`, href: '/money?tab=subs', tone: 'warn' });

    return {
      range,
      kpis: {
        users: { total: usersTotal, added: usersAdded },
        checkIns: { n: checkIns, prev: checkInsPrev },
        sales: { gross: sales._sum.amount ?? 0, commission: sales._sum.commission ?? 0 },
        venues: { active: venuesActive, added: venuesAdded, suspended: venuesSuspended },
      },
      queues: { applications: { n: appsNew, overdue: appsOverdue }, reports: { n: reportsOpen, cases: reportCases.length }, payoutsFailed, subsFailed },
      chart,
      alerts,
      log: log.map((l) => ({ id: l.id, who: l.staff.name, whoId: l.staffId, what: describe(l.action, l.meta as Record<string, unknown> | null), at: l.createdAt.toISOString(), href: hrefFor(l.targetType, l.targetId) })),
    };
  }
}
