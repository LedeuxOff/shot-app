import { z } from 'zod';

/** Вся конфигурация — из переменных окружения (12-factor). Без них сервис не стартует. */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(8),
  JWT_REFRESH_SECRET: z.string().min(8),
  /** Bundle ID iOS-приложения — проверяем aud в токене Sign in with Apple */
  APPLE_BUNDLE_ID: z.string().default('ru.shotapp.ios'),
  CORS_ORIGINS: z.string().default(''),
  // значения по умолчанию — для локального MinIO из docker-compose
  S3_ENDPOINT: z.string().url().default('http://localhost:9000'),
  S3_REGION: z.string().default('ru-1'),
  S3_BUCKET: z.string().default('shot-media'),
  S3_ACCESS_KEY: z.string().default('shot'),
  S3_SECRET_KEY: z.string().default('shot-secret'),
  /** Откуда клиенты читают файлы (в проде — CDN) */
  S3_PUBLIC_URL: z.string().url().default('http://localhost:9000/shot-media'),
  /** HTTP Геокодер Яндекса — адрес ⇄ координаты. Ключ только на сервере, клиентам не отдаём */
  YANDEX_GEOCODER_KEY: z.string().optional(),
  /** Платёжный провайдер. stub — заглушка: платежи, возвраты и выплаты проходят без реальных денег */
  PAYMENTS_PROVIDER: z.enum(['stub']).default('stub'),
  /** off — вход в админку без кода из аутентификатора. Только для локальной разработки, в production сервис не стартует */
  ADMIN_2FA: z.enum(['on', 'off']).default('on'),
});

export type Env = z.infer<typeof schema>;

export const env: Env = (() => {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.ADMIN_2FA === 'off') {
    console.error('ADMIN_2FA=off запрещён в production');
    process.exit(1);
  }
  return parsed.data;
})();
