import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import type { Prisma, StaffRole } from '@prisma/client';
import { STAFF_ROLE_LABEL, type AdminLogEntry, type AdminTeamMember, type Page, type TeamLogKind } from '@shot/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { tempPassword } from '../../common/password';
import { StaffAuditService } from './staff-audit.service';
import type { StaffPrincipal } from './staff.guard';

/** Тексты журнала команды */
function describe(action: string, meta: Record<string, unknown>): { text: string; kind: AdminLogEntry['kind'] } {
  const s = (k: string) => String(meta[k] ?? '');
  const map: Record<string, [string, AdminLogEntry['kind']]> = {
    'auth.login': ['вошёл(а) в админку', 'access'],
    'auth.enroll': ['подключил(а) 2FA и вошёл(а)', 'access'],
    'auth.password': ['сменил(а) пароль', 'access'],
    'team.create': [`добавил(а) сотрудника ${s('name')} · ${s('role')}`, 'access'],
    'team.update': [`изменил(а) сотрудника ${s('name')}${meta.role ? ` · роль: ${s('role')}` : ''}`, 'access'],
    'team.reset2fa': [`сбросил(а) 2FA сотруднику ${s('name')}`, 'access'],
    'team.resetPassword': [`сбросил(а) пароль сотруднику ${s('name')}`, 'access'],
    'team.disable': [`отключил(а) доступ ${s('name')}`, 'access'],
    'team.enable': [`вернул(а) доступ ${s('name')}`, 'access'],
    'application.take': ['взял(а) заявку на проверку', 'mod'],
    'application.checks': ['обновил(а) чек-лист заявки', 'mod'],
    'application.approve': [`одобрил(а) заявку, логин владельца ${s('login')}`, 'mod'],
    'application.rework': ['вернул(а) заявку на доработку', 'mod'],
    'application.reject': ['отклонил(а) заявку', 'mod'],
    'settings.update': [
      `изменил(а) настройки: ${((meta.changes as { key: string; from: unknown; to: unknown }[] | undefined) ?? []).map((c) => `${c.key} ${String(c.from)} → ${String(c.to)}`).join(', ')}`,
      'money',
    ],
    'override.set': [`задал(а) индивидуальные условия «${s('venue')}»`, 'money'],
    'override.remove': [`убрал(а) индивидуальные условия «${s('venue')}»`, 'money'],
  };
  const [text, kind] = map[action] ?? [action, 'access'];
  return { text, kind };
}

const KIND_ACTIONS: Record<Exclude<TeamLogKind, 'all'>, string[]> = {
  money: ['settings.', 'override.', 'payment.', 'refund.'],
  mod: ['application.', 'moderation.', 'review.'],
  access: ['auth.', 'team.'],
};

@Injectable()
export class AdminTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: StaffAuditService,
  ) {}

  async list(me: StaffPrincipal): Promise<AdminTeamMember[]> {
    const rows = await this.prisma.staffAccount.findMany({
      orderBy: [{ disabledAt: 'asc' }, { createdAt: 'asc' }],
      include: { sessions: { orderBy: { createdAt: 'desc' }, take: 1, select: { ip: true } } },
    });
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      role: s.role,
      totpEnabled: Boolean(s.totpSecret),
      invited: !s.lastSeenAt,
      disabled: Boolean(s.disabledAt),
      lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
      lastIp: s.sessions[0]?.ip ?? null,
      isSelf: s.id === me.id,
    }));
  }

  async create(me: StaffPrincipal, input: { name: string; email: string; role: StaffRole }) {
    if (await this.prisma.staffAccount.findUnique({ where: { email: input.email } })) throw new ConflictException('Сотрудник с такой почтой уже есть');
    const password = tempPassword();
    const s = await this.prisma.staffAccount.create({
      data: { name: input.name.trim(), email: input.email, role: input.role, passwordHash: await hash(password), mustChangePassword: true },
    });
    await this.audit.log(me, 'team.create', { type: 'staff', id: s.id }, { name: s.name, role: STAFF_ROLE_LABEL[s.role] });
    return { tempPassword: password, team: await this.list(me) };
  }

  async update(me: StaffPrincipal, id: string, input: { name?: string; role?: StaffRole }) {
    const s = await this.find(id);
    if (input.role && input.role !== s.role) {
      if (id === me.id) throw new BadRequestException('Свою роль менять нельзя — попросите другого суперадмина');
      if (s.role === 'superadmin') await this.ensureAnotherSuperadmin(id);
    }
    await this.prisma.staffAccount.update({ where: { id }, data: { ...(input.name && { name: input.name.trim() }), ...(input.role && { role: input.role }) } });
    // новая роль должна примениться сразу, а не через 30 минут жизни токена
    if (input.role && input.role !== s.role) await this.revokeSessions(id);
    await this.audit.log(me, 'team.update', { type: 'staff', id }, { name: input.name ?? s.name, ...(input.role && { role: STAFF_ROLE_LABEL[input.role] }) });
    return this.list(me);
  }

  /** Потерял телефон: при следующем входе привяжет аутентификатор заново */
  async reset2fa(me: StaffPrincipal, id: string) {
    const s = await this.find(id);
    if (id === me.id) throw new BadRequestException('Свою 2FA сбрасывает другой суперадмин');
    await this.prisma.staffAccount.update({ where: { id }, data: { totpSecret: null } });
    await this.revokeSessions(id);
    await this.audit.log(me, 'team.reset2fa', { type: 'staff', id }, { name: s.name });
    return this.list(me);
  }

  async resetPassword(me: StaffPrincipal, id: string) {
    const s = await this.find(id);
    if (id === me.id) throw new BadRequestException('Свой пароль меняйте при входе');
    const password = tempPassword();
    await this.prisma.staffAccount.update({ where: { id }, data: { passwordHash: await hash(password), mustChangePassword: true } });
    await this.revokeSessions(id);
    await this.audit.log(me, 'team.resetPassword', { type: 'staff', id }, { name: s.name });
    return { tempPassword: password, team: await this.list(me) };
  }

  async setDisabled(me: StaffPrincipal, id: string, disabled: boolean) {
    const s = await this.find(id);
    if (id === me.id) throw new BadRequestException('Нельзя отключить себя');
    if (disabled && s.role === 'superadmin') await this.ensureAnotherSuperadmin(id);
    await this.prisma.staffAccount.update({ where: { id }, data: { disabledAt: disabled ? new Date() : null } });
    if (disabled) await this.revokeSessions(id);
    await this.audit.log(me, disabled ? 'team.disable' : 'team.enable', { type: 'staff', id }, { name: s.name });
    return this.list(me);
  }

  async log(kind: TeamLogKind, cursor?: string): Promise<Page<AdminLogEntry>> {
    const where: Prisma.StaffActionLogWhereInput =
      kind === 'all' ? {} : { OR: KIND_ACTIONS[kind].map((p) => ({ action: { startsWith: p } })) };
    const c = cursor ? new Date(Buffer.from(cursor, 'base64url').toString()) : null;
    const rows = await this.prisma.staffActionLog.findMany({
      where: { ...where, ...(c && { createdAt: { lt: c } }) },
      include: { staff: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 31,
    });
    const page = rows.slice(0, 30);
    return {
      items: page.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), staff: r.staff, ...describe(r.action, (r.meta ?? {}) as Record<string, unknown>) })),
      nextCursor: rows.length > 30 ? Buffer.from(page[page.length - 1]!.createdAt.toISOString()).toString('base64url') : null,
    };
  }

  private async find(id: string) {
    const s = await this.prisma.staffAccount.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Сотрудник не найден');
    return s;
  }

  private async ensureAnotherSuperadmin(exceptId: string) {
    const n = await this.prisma.staffAccount.count({ where: { role: 'superadmin', disabledAt: null, id: { not: exceptId } } });
    if (!n) throw new BadRequestException('Должен остаться хотя бы один суперадмин');
  }

  private async revokeSessions(staffId: string) {
    await this.prisma.staffSession.updateMany({ where: { staffId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
