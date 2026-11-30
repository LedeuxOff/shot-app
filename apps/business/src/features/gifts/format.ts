import type { OrgGift } from '@shot/shared';

const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });

const dayDiff = (iso: string) => {
  const d = new Date(iso);
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const n = new Date();
  const b = Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
  return Math.round((a - b) / 86_400_000);
};

export const fmtTime = (iso: string) => time.format(new Date(iso));

/** «23:20», «вчера», «28 нояб» */
export function fmtWhen(iso: string) {
  const diff = dayDiff(iso);
  if (diff === 0) return fmtTime(iso);
  if (diff === -1) return 'вчера';
  return shortDate.format(new Date(iso)).replace('.', '');
}

export function fmtAgo(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} ч назад` : fmtWhen(iso);
}

export const giftTitle = (g: Pick<OrgGift, 'item' | 'quantity'>) => (g.quantity > 1 ? `${g.item} ×${g.quantity}` : g.item);

/** Пояснение под позицией: кто выдал / когда сгорит / почему возврат */
export function giftNote(g: OrgGift): string {
  switch (g.state) {
    case 'redeemed':
      return g.redeemedAt ? `${g.redeemedBy ?? 'Выдано'} · выдано в ${fmtTime(g.redeemedAt)}` : 'Выдано';
    case 'waiting': {
      const diff = dayDiff(g.expiresAt);
      return `Ещё не забрали · сгорит ${diff === 0 ? 'сегодня' : 'завтра'} в ${fmtTime(g.expiresAt)}`;
    }
    case 'expired':
      return 'Не забрали вовремя · деньги вернули';
    case 'refunded':
      return g.refundReason ? `${g.refundReason} · возврат` : 'Возврат';
  }
}

export const STATE_LABEL = { waiting: 'Ждёт', redeemed: 'Погашен', expired: 'Сгорел', refunded: 'Возврат' } as const;
export const STATE_CLASS = {
  waiting: 'bg-warn-bg text-warn',
  redeemed: 'bg-ok-bg text-ok',
  expired: 'bg-panel-2 text-muted',
  refunded: 'bg-panel-2 text-muted',
} as const;
