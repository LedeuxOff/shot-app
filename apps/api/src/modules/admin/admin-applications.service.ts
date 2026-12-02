import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import type { Prisma, VenueApplication } from '@prisma/client';
import {
  expandHours,
  isValidAccount,
  isValidInn,
  isValidOgrn,
  MANUAL_CHECKS,
  type AdminApplicationDetail,
  type AdminApplicationList,
  type AdminApplicationRow,
  type AdminApplicationTab,
  type AdminApproveResult,
  type Application,
  type ApplicationData,
  type JoinStep,
  type ManualCheck,
} from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SmsService } from '../../common/sms.service';
import { tempPassword } from '../../common/password';
import { translit } from '../../common/translit';
import { StorageService } from '../storage/storage.service';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../payments/payment-provider';

const include = { assignee: { select: { id: true, name: true } } } satisfies Prisma.VenueApplicationInclude;
type Row = Prisma.VenueApplicationGetPayload<{ include: typeof include }>;

const ACTION_TEXT: Record<string, string> = {
  'application.take': 'взял(а) заявку на проверку',
  'application.checks': 'обновил(а) чек-лист',
  'application.approve': 'одобрил(а) заявку и создал(а) аккаунт',
  'application.rework': 'вернул(а) на доработку',
  'application.reject': 'отклонил(а) заявку',
};

@Injectable()
export class AdminApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly sms: SmsService,
    private readonly audit: StaffAuditService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  async list(tab: AdminApplicationTab, onlyMine: string | null): Promise<AdminApplicationList> {
    const status = { new: 'submitted', rework: 'rework', approved: 'approved', rejected: 'rejected' } as const;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [rows, ...counts] = await Promise.all([
      this.prisma.venueApplication.findMany({
        where: { status: status[tab], ...(onlyMine && { assigneeId: onlyMine }) },
        include,
        // новые — самые старые сверху: их пора проверить первыми
        orderBy: tab === 'new' ? { submittedAt: 'asc' } : { updatedAt: 'desc' },
        take: 200,
      }),
      ...(['new', 'rework', 'approved', 'rejected'] as const).map((t) => this.prisma.venueApplication.count({ where: { status: status[t] } })),
      this.prisma.venueApplication.count({ where: { status: 'approved', reviewedAt: { gte: startOfDay } } }),
    ]);
    const [n = 0, r = 0, a = 0, j = 0, today = 0] = counts;
    return { items: rows.map((x) => this.row(x)), tabs: { new: n, rework: r, approved: a, rejected: j }, approvedToday: today };
  }

  async detail(id: string): Promise<AdminApplicationDetail> {
    const app = await this.find(id);
    const data = this.data(app);
    const [logs, reviewer] = await Promise.all([
      this.prisma.staffActionLog.findMany({
        where: { targetType: 'application', targetId: id },
        include: { staff: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      app.reviewedBy ? this.prisma.staffAccount.findUnique({ where: { id: app.reviewedBy }, select: { name: true } }) : null,
    ]);
    const history = logs.map((l) => ({ at: l.createdAt.toISOString(), who: l.staff.name, text: ACTION_TEXT[l.action] ?? l.action }));
    if (app.submittedAt) history.push({ at: app.submittedAt.toISOString(), who: data.company.ownerName || 'Владелец', text: 'подал(а) заявку' });

    return {
      ...this.row(app),
      application: this.toApplication(app),
      manualChecks: app.checks.filter((c): c is ManualCheck => MANUAL_CHECKS.some(([k]) => k === c)),
      ownerLoginPreview: `${translit(data.company.ownerName.split(/\s+/)[0] ?? '') || 'owner'}.${translit(data.venue.name) || 'venue'}`,
      reviewer: reviewer && app.reviewedAt ? { name: reviewer.name, at: app.reviewedAt.toISOString() } : null,
      history,
    };
  }

  async take(staff: StaffPrincipal, id: string) {
    await this.find(id);
    await this.prisma.venueApplication.update({ where: { id }, data: { assigneeId: staff.id } });
    await this.audit.log(staff, 'application.take', { type: 'application', id });
    return this.detail(id);
  }

  async setChecks(staff: StaffPrincipal, id: string, checks: ManualCheck[]) {
    await this.find(id);
    await this.prisma.venueApplication.update({ where: { id }, data: { checks } });
    await this.audit.log(staff, 'application.checks', { type: 'application', id }, { checks });
    return this.detail(id);
  }

  async rework(staff: StaffPrincipal, id: string, reason: string) {
    const app = await this.pending(id);
    await this.prisma.venueApplication.update({
      where: { id },
      data: { status: 'rework', rejectReason: reason, reviewedAt: new Date(), reviewedBy: staff.id },
    });
    await this.audit.log(staff, 'application.rework', { type: 'application', id }, { reason });
    await this.sms.send(app.phone, 'Shot: заявку на подключение нужно поправить. Подробности — на business.shot-app.ru/join');
    return this.detail(id);
  }

  async reject(staff: StaffPrincipal, id: string, reason: string) {
    const app = await this.pending(id);
    await this.prisma.venueApplication.update({
      where: { id },
      data: { status: 'rejected', rejectReason: reason, reviewedAt: new Date(), reviewedBy: staff.id },
    });
    await this.audit.log(staff, 'application.reject', { type: 'application', id }, { reason });
    await this.sms.send(app.phone, 'Shot: к сожалению, заявку на подключение отклонили. Подробности — на business.shot-app.ru/join');
    return this.detail(id);
  }

  /**
   * Одобрение: заведение, аккаунт владельца (или новая точка у существующего владельца сети), меню.
   * Всё в одной транзакции — либо заведение создано целиком, либо ничего.
   */
  async approve(staff: StaffPrincipal, id: string, location: { lat: number; lng: number } | undefined): Promise<AdminApproveResult> {
    const app = await this.pending(id);
    const d = this.data(app);
    const point = location ?? d.venue.location;
    if (!point) throw new BadRequestException('Поставьте точку входа на карте');

    const slug = await this.freeSlug(translit(d.venue.name) || 'venue');
    const existing = await this.prisma.orgAccount.findFirst({
      where: { phone: app.phone, disabledAt: null, memberships: { some: { role: 'owner', disabledAt: null } } },
    });
    const password = existing ? null : tempPassword();
    const digits = (s: string) => s.replace(/\D/g, '');
    const requisites = {
      legalName: (d.payout.recipient || d.company.legalName).trim(),
      inn: digits(d.company.inn),
      ogrn: digits(d.company.ogrn),
      bik: digits(d.payout.bik),
      account: digits(d.payout.account),
    };
    const verified = await this.provider.verifyAccount(requisites);
    const login = existing?.login ?? (await this.freeLogin(d.company.ownerName, slug));

    const venue = await this.prisma.$transaction(async (tx) => {
      const v = await tx.venue.create({
        data: {
          name: d.venue.name.trim(),
          address: d.venue.address.trim(),
          capacity: d.venue.capacity ?? 0,
          formats: d.venue.formats,
          hours: d.venue.hours as unknown as Prisma.InputJsonValue,
          phone: d.venue.phone || null,
          link: d.venue.link || null,
          slug,
          status: 'active',
          plan: 'basic',
        },
      });
      await tx.$executeRaw`UPDATE "Venue" SET location = ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326)::geography WHERE id = ${v.id}`;
      await tx.venueMember.create({
        data: {
          role: 'owner',
          venue: { connect: { id: v.id } },
          account: existing
            ? { connect: { id: existing.id } }
            : { create: { login, name: d.company.ownerName.trim(), phone: app.phone, passwordHash: await hash(password!), mustChangePassword: true } },
        },
      });
      await tx.venueRequisites.create({
        data: { venueId: v.id, ...requisites, offerAcceptedAt: app.submittedAt ?? new Date(), verifiedAt: verified ? new Date() : null },
      });
      await tx.menuItem.createMany({
        data: d.menu
          .filter((m) => m.title.trim() && m.price >= 100)
          .map((m, i) => ({ venueId: v.id, title: m.title.trim(), price: m.price, category: m.category, sort: i })),
      });
      await tx.venueApplication.update({
        where: { id },
        data: { status: 'approved', reviewedAt: new Date(), reviewedBy: staff.id, venueId: v.id, rejectReason: null },
      });
      return v;
    });

    // Файлы заявки переносим в папку заведения (после транзакции: S3 в неё не входит)
    const files: Prisma.VenueUpdateInput = {};
    for (const [field, key] of [['coverKey', d.venue.coverKey], ['logoKey', d.venue.logoKey]] as const) {
      if (!key) continue;
      const to = key.replace(`applications/${id}/`, `venues/${venue.id}/`);
      await this.storage.copy(key, to).then(
        () => (files[field] = to),
        () => undefined, // не критично: владелец загрузит заново в профиле
      );
    }
    if (Object.keys(files).length) await this.prisma.venue.update({ where: { id: venue.id }, data: files });

    await this.audit.log(staff, 'application.approve', { type: 'application', id }, { venueId: venue.id, login });
    await this.sms.send(
      app.phone,
      password
        ? `Shot: «${venue.name}» подключено! Кабинет business.shot-app.ru, логин ${login}, временный пароль ${password}`
        : `Shot: «${venue.name}» подключено! Оно уже в вашем кабинете business.shot-app.ru (логин ${login})`,
    );
    return { venueId: venue.id, ownerLogin: login, existingAccount: Boolean(existing) };
  }

  private async pending(id: string) {
    const app = await this.find(id);
    if (app.status !== 'submitted') throw new BadRequestException('Заявка уже рассмотрена');
    return app;
  }

  private async find(id: string): Promise<Row> {
    const app = await this.prisma.venueApplication.findUnique({ where: { id }, include });
    if (!app) throw new NotFoundException('Заявка не найдена');
    return app;
  }

  private data(app: VenueApplication): ApplicationData {
    const d = app.data as unknown as ApplicationData;
    return { ...d, venue: { ...d.venue, location: d.venue.location ?? null, hours: expandHours(d.venue.hours) } };
  }

  private row(app: Row): AdminApplicationRow {
    const d = this.data(app);
    return {
      id: app.id,
      number: `#${app.id.slice(-5).toUpperCase()}`,
      venueName: d.venue.name || 'Без названия',
      formats: d.venue.formats,
      address: d.venue.address,
      legalName: d.company.legalName,
      inn: d.company.inn,
      status: app.status,
      submittedAt: app.submittedAt?.toISOString() ?? null,
      autoChecks: {
        company: isValidInn(d.company.inn) && isValidOgrn(d.company.ogrn) ? 'ok' : 'bad',
        account: isValidAccount(d.payout.account, d.payout.bik) ? 'ok' : 'bad',
        location: d.venue.location ? 'ok' : 'warn',
      },
      assignee: app.assignee,
    };
  }

  private toApplication(app: VenueApplication): Application {
    const data = this.data(app);
    return {
      id: app.id,
      phone: app.phone,
      status: app.status,
      step: app.step as JoinStep,
      data,
      coverUrl: this.storage.url(data.venue.coverKey),
      logoUrl: this.storage.url(data.venue.logoKey),
      submittedAt: app.submittedAt?.toISOString() ?? null,
      rejectReason: app.rejectReason,
    };
  }

  private async freeSlug(base: string): Promise<string> {
    for (let i = 1; i < 100; i++) {
      const slug = i === 1 ? base : `${base}${i}`;
      if (!(await this.prisma.venue.findUnique({ where: { slug }, select: { id: true } }))) return slug;
    }
    throw new BadRequestException('Не удалось подобрать адрес заведения');
  }

  private async freeLogin(ownerName: string, slug: string): Promise<string> {
    const base = translit(ownerName.trim().split(/\s+/)[0] ?? '') || 'owner';
    for (let i = 1; i < 100; i++) {
      const login = `${i === 1 ? base : base + i}.${slug}`;
      if (!(await this.prisma.orgAccount.findUnique({ where: { login }, select: { id: true } }))) return login;
    }
    throw new BadRequestException('Не удалось подобрать логин');
  }
}
