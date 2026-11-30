import type { Kopecks } from './domain';

/** Контракты раздела «Меню» кабинета (/api/v1/org/menu) */

export const MENU_CATEGORIES = ['cocktail', 'shot', 'soft', 'wine'] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

export const MENU_CATEGORY_LABEL: Record<MenuCategory, string> = {
  cocktail: 'Коктейли',
  shot: 'Шоты',
  soft: 'Безалкогольное',
  wine: 'Пиво и вино',
};

/** Алкогольные категории дарятся только гостям с подтверждённым 18+ */
export const isAlcoholCategory = (c: MenuCategory) => c !== 'soft';

export const MENU_LIMITS = { title: 80, volume: 40, description: 300, maxPriceRub: 100_000 } as const;

export interface OrgMenuItem {
  id: string;
  title: string;
  category: MenuCategory;
  price: Kopecks;
  volume: string | null;
  description: string | null;
  available: boolean;
  /** Сколько штук подарили за 30 дней */
  gifted30d: number;
}

export interface OrgMenu {
  items: OrgMenuItem[];
  /** Средний чек угощения за 30 дней, null — подарков ещё не было */
  avgGift: Kopecks | null;
}

export interface OrgMenuItemInput {
  title: string;
  category: MenuCategory;
  price: Kopecks;
  volume?: string | null;
  description?: string | null;
  available: boolean;
}
