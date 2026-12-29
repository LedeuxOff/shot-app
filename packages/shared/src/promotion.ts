/** Платное продвижение заведений (Shot Pro): «Популярное», баннер в ленте, метка на карте */
export const PROMO_FORMATS = ['top', 'feed', 'map'] as const;
export type PromoFormat = (typeof PROMO_FORMATS)[number];
export const PROMO_FORMAT_LABEL: Record<PromoFormat, [string, string]> = {
  top: ['Популярное', 'первые 3 места в списке «Популярное» рядом с вами'],
  feed: ['Баннер в ленте', 'карточка в ленте между постами, раз в 15 постов'],
  map: ['Метка на карте', 'увеличенная метка со свечением на карте'],
};
/** Сколько показов в среднем даёт рубль бюджета — для прогноза */
export const PROMO_VIEWS_PER_RUB: Record<PromoFormat, number> = { top: 3.2, feed: 4.7, map: 2.3 };
export const PROMO_BUDGET = { min: 1_000, max: 5_000_000 } as const;

export type CampaignStatus = 'on' | 'plan' | 'pause' | 'end';

export interface CampaignRow {
  id: string;
  venue: { id: string; name: string };
  format: PromoFormat;
  startsAt: string;
  endsAt: string;
  hoursFrom: number;
  hoursTo: number;
  /** копейки */
  budget: number;
  spent: number;
  views: number;
  came: number;
  status: CampaignStatus;
  /** почему пауза: вручную или заведение приостановлено */
  pauseReason: string | null;
  canceled: boolean;
  createdBy: string;
}

export interface CampaignList {
  kpis: { active: number; venues: number; views7: number; came7: number; revenueMonth: number };
  items: CampaignRow[];
}

export interface CampaignInput {
  venueId: string;
  format: PromoFormat;
  startsAt: string;
  endsAt: string;
  budget: number;
  hoursFrom: number;
  hoursTo: number;
}
