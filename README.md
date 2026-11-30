# Shot

Монорепозиторий веба и бэкенда. Мобильные приложения — в отдельных репозиториях.

| Путь | Что | Адрес (prod) |
|---|---|---|
| `apps/business` | Кабинет заведения (Vite + React) | business.shot-app.ru |
| `apps/admin` | Админ-панель Shot | admin.shot-app.ru |
| `apps/api` | API (NestJS + Prisma + PostgreSQL/PostGIS) | api.shot-app.ru |
| `packages/ui` | Общие компоненты и тема | — |
| `packages/shared` | Типы, роли, настройки платформы | — |

## Запуск

Нужны Node 22, pnpm 9 (`corepack enable`), Docker.

```bash
cp .env.example .env
pnpm install
pnpm infra:up                                   # PostgreSQL + Redis
pnpm --filter @shot/api prisma:migrate          # первая миграция
pnpm dev                                        # всё сразу
```

- кабинет: http://localhost:5173
- админка: http://localhost:5174
- API: http://localhost:3000/api/v1/health · Swagger: http://localhost:3000/api/docs

## Правила

- Деньги — только в копейках (целые числа).
- Модуль API работает только со своими таблицами; к чужим — через сервис модуля.
- Сервисы без состояния: сессии и кеш — в Redis, файлы — в S3.
- Конфигурация — только через переменные окружения.
