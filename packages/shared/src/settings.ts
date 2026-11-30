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
