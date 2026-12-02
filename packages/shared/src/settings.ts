/**
 * Значения платформы по умолчанию. В рантайме источник правды — таблица PlatformSettings
 * (редактируется в админке, раздел «Настройки») и VenueOverride для отдельных заведений.
 */
export const DEFAULT_PLATFORM_SETTINGS = {
  /** Комиссия Shot с угощения, % */
  commissionBasePercent: 12,
  commissionProPercent: 8,
  /** Цена Shot Pro, ₽ */
  proPriceMonthly: 10_000,
  proPriceYearly: 100_000,
  proTrialDays: 0,
  /** Сколько живёт неиспользованный подарок, после — автоматический возврат */
  giftTtlHours: 24,
  giftAutoRefund: true,
  giftReminderHoursBefore: 3,
  /** Чек-ин */
  checkinDurationHours: 3,
  checkinExtendReminderMinutes: 30,
  checkinRadiusMeters: 100,
  /** Метка HOT, доля заполненности */
  hotThreshold: 0.8,
} as const;

export type PlatformSettings = { -readonly [K in keyof typeof DEFAULT_PLATFORM_SETTINGS]: (typeof DEFAULT_PLATFORM_SETTINGS)[K] extends boolean ? boolean : number };

/** Что можно переопределить для отдельного заведения (раздел «Индивидуальные условия») */
export const OVERRIDABLE_SETTINGS = ['commissionBasePercent', 'commissionProPercent', 'proPriceMonthly', 'proPriceYearly', 'giftTtlHours'] as const;
export type OverridableSetting = (typeof OVERRIDABLE_SETTINGS)[number];

/** Пределы значений: защита от опечатки «120%» */
export const SETTINGS_LIMITS: Record<Exclude<keyof PlatformSettings, 'giftAutoRefund'>, [number, number]> = {
  commissionBasePercent: [0, 30],
  commissionProPercent: [0, 30],
  proPriceMonthly: [0, 1_000_000],
  proPriceYearly: [0, 10_000_000],
  proTrialDays: [0, 90],
  giftTtlHours: [1, 168],
  giftReminderHoursBefore: [0, 24],
  checkinDurationHours: [1, 12],
  checkinExtendReminderMinutes: [5, 120],
  checkinRadiusMeters: [30, 1000],
  hotThreshold: [0.5, 1],
};
