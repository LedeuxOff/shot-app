# Shot — iOS

SwiftUI, iOS 17+. Проект Xcode генерируется из `project.yml`.

## Запуск

```bash
brew install xcodegen
cd apps/ios
xcodegen
open Shot.xcodeproj
```

Выберите симулятор iPhone и нажмите Run. API должен работать на `localhost:3000` (`pnpm dev:api`).

- **Код из SMS** в режиме разработки пишется в лог API (строка `SMS → +7…`).
- **Sign in with Apple** работает только на устройстве или в симуляторе с Apple ID и с вашим Team ID: впишите его в `project.yml` → `DEVELOPMENT_TEAM` и запустите `xcodegen` ещё раз. Bundle ID — `ru.shotapp.ios`, он же `APPLE_BUNDLE_ID` в `.env` API.
- **Шрифты** Unbounded и Manrope (Google Fonts, лицензия OFL): положите файлы `Unbounded-Medium.ttf`, `Unbounded-Bold.ttf`, `Manrope-Regular.ttf`, `Manrope-Medium.ttf`, `Manrope-SemiBold.ttf`, `Manrope-Bold.ttf` в `Shot/Resources/Fonts`. Без них приложение работает на системном шрифте.
- **Адрес API**: Debug — `http://localhost:3000/api/v1`, Release — `https://api.shot-app.ru/api/v1` (`project.yml` → `SHOT_API_URL`). С телефона в одной Wi-Fi сети укажите IP компьютера.
