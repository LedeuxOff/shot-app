/**
 * Платёжный провайдер за интерфейсом: модули знают только его.
 * Подключение ЮKassa / Т-Банка / CloudPayments — новая реализация этого интерфейса, остальной код не меняется.
 */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type ProviderPayoutStatus = 'processing' | 'paid' | 'failed';

export interface PaymentProvider {
  readonly name: string;
  /** Проверить, что счёт существует и принадлежит этому ИНН */
  verifyAccount(r: { inn: string; bik: string; account: string }): Promise<boolean>;
  /** Перевести заведению сумму выплаты (копейки) */
  payout(p: { venueId: string; amount: number; bik: string; account: string; reference: string }): Promise<{ externalId: string }>;
  payoutStatus(externalId: string): Promise<ProviderPayoutStatus>;
  /** Вернуть гостю деньги за угощение (копейки, вместе с комиссией) */
  refund(p: { giftId: string; amount: number; reason: string }): Promise<{ externalId: string }>;
}
