import { randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { isValidAccount, isValidInn } from '@shot/shared';
import type { PaymentProvider, ProviderPayoutStatus } from './payment-provider';

/** Выплата «доходит» через 2 минуты — чтобы в кабинете было видно статус «В обработке» */
const SETTLE_MS = 2 * 60_000;

/** Заглушка: денег не двигает, только пишет в лог. Для разработки и до выбора провайдера */
@Injectable()
export class StubPaymentProvider implements PaymentProvider {
  readonly name = 'stub';
  private readonly log = new Logger('Payments·stub');

  async verifyAccount(r: { inn: string; bik: string; account: string }): Promise<boolean> {
    return isValidInn(r.inn) && isValidAccount(r.account, r.bik);
  }

  async payout(p: { venueId: string; amount: number; reference: string }): Promise<{ externalId: string }> {
    this.log.log(`выплата ${p.venueId}: ${(p.amount / 100).toFixed(2)} ₽ · ${p.reference}`);
    return { externalId: `stub_po_${Date.now()}_${randomBytes(4).toString('hex')}` };
  }

  async payoutStatus(externalId: string): Promise<ProviderPayoutStatus> {
    const at = Number(externalId.split('_')[2]);
    return Number.isFinite(at) && Date.now() - at >= SETTLE_MS ? 'paid' : 'processing';
  }

  async bindCard(p: { venueId: string }): Promise<{ token: string; brand: string; last4: string }> {
    const last4 = String(1000 + Math.floor(Math.random() * 9000));
    this.log.log(`карта привязана ${p.venueId}: •••• ${last4}`);
    return { token: `stub_card_${randomBytes(6).toString('hex')}`, brand: 'Мир', last4 };
  }

  /** Карта с последними цифрами 0000 «не проходит» — чтобы проверить неуспешное списание */
  async chargeCard(p: { token: string; amount: number; reference: string }): Promise<{ ok: true; externalId: string } | { ok: false; reason: string }> {
    this.log.log(`списание ${(p.amount / 100).toFixed(2)} ₽ · ${p.reference}`);
    if (p.token.endsWith('0000')) return { ok: false, reason: 'Недостаточно средств' };
    return { ok: true, externalId: `stub_ch_${Date.now()}_${randomBytes(4).toString('hex')}` };
  }

  /** Счёт «оплачивается» через 2 минуты */
  async invoiceStatus(p: { number: string; createdAt: Date }): Promise<'pending' | 'paid'> {
    return Date.now() - p.createdAt.getTime() >= SETTLE_MS ? 'paid' : 'pending';
  }

  async refund(p: { giftId: string; amount: number; reason: string }): Promise<{ externalId: string }> {
    this.log.log(`возврат за угощение ${p.giftId}: ${(p.amount / 100).toFixed(2)} ₽ · ${p.reason}`);
    return { externalId: `stub_rf_${Date.now()}_${randomBytes(4).toString('hex')}` };
  }
}
