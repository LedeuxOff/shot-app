import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import type { Prisma } from '@prisma/client';
import type { OrgStaffDetail, OrgStaffInput, OrgStaffMember, OrgStaffWithPassword, StaffStatus } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { businessDay } from '../../common/business-day';
import { tempPassword } from '../../common/password';
import { translit } from '../../common/translit';
import { AuditService } from '../audit/audit.service';
import { OrgSessionService } from '../org-auth/org-session.service';
import type { OrgPrincipal } from '../org-auth/org-auth.types';
import { actionText } from './action-text';

const include = { account: { include: { memberships: { select: { role: true, disabledAt: true } } } } } satisfies Prisma.VenueMemberInclude;
type MemberRow = Prisma.VenueMemberGetPayload<{ include: typeof include }>;

const OWNER_ONLY = 'Владельца может изменить только поддержка Shot';

/**
 * Сотрудники заведения. Сотрудник получает свою учётку на каждое заведение (логин имя.<slug>),
 * владелец сети — одну на все свои заведения.
 */
@Injectable()
export class OrgStaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: OrgSessionService,
  ) {}

  async list(actor: OrgPrincipal): Promise<OrgStaffMember[]> {
    const members = await this.prisma.venueMember.findMany({ where: { venueId: actor.venueId }, include, orderBy: { createdAt: 'asc' } });
    const qr = await this.qrToday(actor.venueId);
    const order = { owner: 0, admin: 1, bartender: 2 } as const;
    return members
      .map((m) => toDto(m, actor, qr.get(m.id) ?? 0))
      .sort((a, b) => Number(a.status === 'disabled') - Number(b.status === 'disabled') || order[a.role] - order[b.role]);
  }

  async detail(actor: OrgPrincipal, id: string): Promise<OrgStaffDetail> {
    const m = await this.find(actor, id);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [qr, qr30d, actions30d, log] = await Promise.all([
      this.qrToday(actor.venueId),
      this.prisma.gift.count({ where: { redeemedById: id, redeemedAt: { gte: since } } }),
      this.prisma.actionLog.count({ where: { memberId: id, createdAt: { gte: since } } }),
      this.prisma.actionLog.findMany({ where: { memberId: id }, orderBy: { createdAt: 'desc' }, take: 6 }),
    ]);
    return {
      ...toDto(m, actor, qr.get(id) ?? 0),
      stats: { qr30d, actions30d },
      log: log.map((l) => ({ at: l.createdAt.toISOString(), text: actionText(l.action, l.meta) })),
    };
  }

  async create(actor: OrgPrincipal, input: OrgStaffInput): Promise<OrgStaffWithPassword> {
    const venue = await this.prisma.venue.findUniqueOrThrow({ where: { id: actor.venueId }, select: { slug: true, id: true } });
    const login = await this.freeLogin(input.name, venue.slug ?? venue.id.slice(-6));
    const password = tempPassword();

    const member = await this.prisma.venueMember.create({
      data: {
        role: input.role,
        venue: { connect: { id: actor.venueId } },
        account: {
          create: { login, name: input.name.trim(), phone: input.phone?.trim() || null, passwordHash: await hash(password), mustChangePassword: true },
        },
      },
      include,
    });
    await this.audit.log(actor, 'staff.create', member.id, { name: member.account.name, role: input.role });
    return { member: toDto(member, actor, 0), tempPassword: password };
  }

  async update(actor: OrgPrincipal, id: string, input: Partial<OrgStaffInput>): Promise<OrgStaffMember> {
    const m = await this.find(actor, id);
    const otherOwner = isOwnerAccount(m) && m.accountId !== actor.accountId;
    if (otherOwner && input.role !== undefined && input.role !== m.role) throw new ForbiddenException(OWNER_ONLY);

    if (input.role && m.role === 'owner' && input.role !== 'owner') await this.ensureAnotherOwner(actor.venueId, id);

    await this.prisma.$transaction([
      this.prisma.venueMember.update({ where: { id }, data: { ...(input.role && { role: input.role }) } }),
      this.prisma.orgAccount.update({
        where: { id: m.accountId },
        data: {
          ...(input.name !== undefined && { name: input.name.trim() }),
          ...(input.phone !== undefined && { phone: input.phone?.trim() || null }),
        },
      }),
    ]);
    await this.audit.log(actor, 'staff.update', id, { name: input.name ?? m.account.name, role: input.role ?? m.role });
    return toDto(await this.find(actor, id), actor, 0);
  }

  async resetPassword(actor: OrgPrincipal, id: string): Promise<OrgStaffWithPassword> {
    const m = await this.find(actor, id);
    if (m.accountId === actor.accountId) throw new BadRequestException('Свой пароль меняйте через вход в кабинет');
    if (isOwnerAccount(m)) throw new ForbiddenException(OWNER_ONLY);

    const password = tempPassword();
    await this.prisma.orgAccount.update({ where: { id: m.accountId }, data: { passwordHash: await hash(password), mustChangePassword: true } });
    await this.sessions.revokeAll(m.accountId);
    await this.audit.log(actor, 'staff.reset', id, { name: m.account.name });
    return { member: toDto(await this.find(actor, id), actor, 0), tempPassword: password };
  }

  async setDisabled(actor: OrgPrincipal, id: string, disabled: boolean): Promise<OrgStaffMember> {
    const m = await this.find(actor, id);
    if (m.accountId === actor.accountId) throw new BadRequestException('Нельзя отключить собственный доступ');
    if (isOwnerAccount(m)) throw new ForbiddenException(OWNER_ONLY);

    await this.prisma.venueMember.update({ where: { id }, data: { disabledAt: disabled ? new Date() : null } });
    // других заведений у сотрудника нет — выкидываем из кабинета сразу, а не через 15 минут жизни токена
    if (disabled) await this.sessions.revokeAll(m.accountId);
    await this.audit.log(actor, disabled ? 'staff.disable' : 'staff.enable', id, { name: m.account.name });
    return toDto(await this.find(actor, id), actor, 0);
  }

  private async find(actor: OrgPrincipal, id: string): Promise<MemberRow> {
    const m = await this.prisma.venueMember.findFirst({ where: { id, venueId: actor.venueId }, include });
    if (!m) throw new NotFoundException('Сотрудник не найден');
    return m;
  }

  private async ensureAnotherOwner(venueId: string, exceptMemberId: string) {
    const owners = await this.prisma.venueMember.count({
      where: { venueId, role: 'owner', disabledAt: null, id: { not: exceptMemberId } },
    });
    if (!owners) throw new BadRequestException('Сначала назначьте другого владельца — у заведения должен остаться хотя бы один');
  }

  private async qrToday(venueId: string): Promise<Map<string, number>> {
    const { timezone } = await this.prisma.venue.findUniqueOrThrow({ where: { id: venueId }, select: { timezone: true } });
    const rows = await this.prisma.gift.groupBy({
      by: ['redeemedById'],
      where: { venueId, status: 'redeemed', redeemedAt: { gte: businessDay(new Date(), timezone).start } },
      _count: { _all: true },
    });
    return new Map(rows.filter((r) => r.redeemedById).map((r) => [r.redeemedById!, r._count._all]));
  }

  /** lena.polnoch → lena2.polnoch → … */
  private async freeLogin(name: string, suffix: string): Promise<string> {
    const base = translit(name.trim().split(/\s+/)[0] ?? '') || 'staff';
    for (let i = 1; i < 100; i++) {
      const login = `${i === 1 ? base : base + i}.${suffix}`;
      if (!(await this.prisma.orgAccount.findUnique({ where: { login }, select: { id: true } }))) return login;
    }
    throw new BadRequestException('Не удалось подобрать логин');
  }
}

const isOwnerAccount = (m: MemberRow) => m.account.memberships.some((x) => x.role === 'owner' && !x.disabledAt);

function toDto(m: MemberRow, actor: OrgPrincipal, qrToday: number): OrgStaffMember {
  const status: StaffStatus = m.disabledAt || m.account.disabledAt ? 'disabled' : m.account.mustChangePassword ? 'invited' : 'active';
  return {
    id: m.id,
    name: m.account.name,
    login: m.account.login,
    phone: m.account.phone,
    role: m.role,
    status,
    lastSeenAt: m.account.lastSeenAt?.toISOString() ?? null,
    qrToday,
    since: m.createdAt.toISOString(),
    isSelf: m.accountId === actor.accountId,
    isOwnerAccount: isOwnerAccount(m),
  };
}
