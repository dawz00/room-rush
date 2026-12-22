# ROOM RUSH

Соревновательная мобильная игра в реальном мире: игроки получают один и тот же обычный бытовой предмет, ищут его у себя дома, фотографируют через встроенную камеру и соревнуются за рейтинг Elo.

Название `ROOM RUSH` вынесено в `app/src/config/app.ts` (`APP_NAME`), поэтому меняется в одном месте.

## Игровые режимы
| Режим | Код | Игроков | Команды | Формат |
|---|---|---|---|---|
| **Duel 1v1** | `1v1` | 2 | 2 × 1 | Основной соревновательный режим по умолчанию |
| **Teams 2v2** | `2v2` | 4 | 2 × 2 | Побеждает команда, чей участник быстрее подтвердит предмет |
| **Free-For-All 1v3** | `ffa3` | 3 | 3 × 1 | Каждый сам за себя (3 игрока) |
| **Free-For-All 1v4** | `ffa4` | 4 | 4 × 1 | Каждый сам за себя (4 игрока) |

**Правила матча** (хранятся централизованно в таблице `app_config`):
- Победа: первый, кто наберёт **3** очка раундов.
- Раунды: до **5** основных (+ до **2** дополнительных при ничьей, максимум **7**).
- Таймер раунда: **45 секунд** (синхронизируется через NTP-смещение `server_time()`).
- Попытки на раунд: максимум **3** фото.
- Ничья по скорости: разница меньше **750 мс** → раунд считается ничьей.
- Пропуск: кнопка **NOT IN MY HOME** (1 раз за матч на игрока; раунд меняется только при единогласном решении).
- Переподключение: **15 секунд** до технического поражения команды.

## Стек технологий
- **Frontend:** React Native, Expo SDK 58, TypeScript, Expo Router, Expo Camera, Expo Image Manipulator, Expo Haptics, Expo Notifications, React Native Reanimated, SVG.
- **Backend:** Supabase (PostgreSQL, Auth, Realtime Broadcast, Private Storage, Edge Functions на Deno).
- **AI Vision:** модульный `ImageVerificationService` (`supabase/functions/_shared/imageVerificationService.ts`) с поддержкой **OpenAI `gpt-4o-mini`**, **Google Gemini `gemini-2.5-flash`** и безопасного `mock`-режима для локальной разработки (при `mock` матч всегда помечается `test_mode=true` и **не начисляет рейтинг**).
- **Тесты:** Vitest (чистая игровая логика клиента) + `scripts/e2e-test.mjs` (живые интеграционные тесты против локального Supabase и Edge Functions).

## Структура репозитория
```text
room-rush/
├── app/                         # Мобильное приложение (Expo + TypeScript + Expo Router)
│   ├── src/app/                 # Все экраны (Home, Matchmaking, Lobby, Match+Camera, Result, Leaderboard, Friends, Profile, Settings, Admin)
│   ├── src/components/ui/       # Единый UI-кит (Button, Card, ItemCard, Timer, Scoreboard, RankBadge, Avatar, Toast, Modal...)
│   ├── src/config/app.ts        # Центральное название ROOM RUSH, режимы, константы и env
│   ├── src/i18n/                # Словари EN / RU
│   ├── src/lib/                 # Supabase, API-клиент, timeSync, realtime, gameRules, authContext, push, analytics
│   ├── src/theme/               # Палитра, типографика, отступы, цвета дивизионов
│   ├── app.json / eas.json      # Конфиг Expo и профили EAS Build
│   └── .env.example             # Шаблон переменных клиента (без секретов)
├── supabase/
│   ├── migrations/
│   │   ├── 20261222000001_schema.sql                  # 20 таблиц + app_config
│   │   ├── 20261222000002_rls_and_storage.sql         # RLS, бакет round-photos, Realtime auth, очистка 30 дней
│   │   ├── 20261222000003_game_rpcs.sql               # Движок матчей, Elo, достижения, античит, skip, forfeit
│   │   ├── 20261222000004_social_stats_admin_rpcs.sql # Друзья, лидерборды, статистика, админка, аналитика
│   │   └── 20261222000005_seed_items_and_achievements.sql # 108 предметов (EN/RU) + 9 достижений
│   ├── functions/
│   │   ├── _shared/imageVerificationService.ts        # Слой AI-проверки (OpenAI / Gemini / Mock)
│   │   ├── submit-photo/index.ts                      # Проверка фото, SHA-256 антидубль, загрузка и фиксация
│   │   └── delete-account/index.ts                    # Удаление фото и аккаунта
│   └── seed.sql                 # Без фейковых пользователей!
├── docs/
│   ├── API.md                   # Полный контракт клиент ↔ сервер
│   ├── SUPABASE_SETUP.md        # Инструкция по облачному Supabase и ключам AI
│   └── TESTING_TWO_PLAYERS.md   # Инструкция по тесту на 2 телефонах / E2E
└── scripts/e2e-test.mjs         # Автоматический живой E2E-тест бэкенда
```

## Стоимость запуска (в €)
| Сервис | Старт / тест | Примечание |
|---|---|---|
| Supabase (DB + Auth + Realtime + Storage + Functions) | **0 €/мес** | Free Tier хватает на тест и первых игроков |
| Expo Go (iPhone 13 Pro / Android) | **0 €** | Тестирование без оплаты стора |
| Android APK через EAS Build | **0 €** | Free Tier EAS |
| Vision AI (`gemini-2.5-flash` или `gpt-4o-mini`) | **~1–3 €** за 1 000 фото | В Gemini есть бесплатный лимит для тестов |
| Apple Developer Account (для App Store / Apple Sign-In) | **~92 €/год** | Нужен только перед публичным релизом на iOS |

## Что проверено вживую vs что требует внешней настройки
**Проверено вживую:**
- Все 5 SQL-миграций применены без ошибок в локальном Supabase.
- База из **108 бытовых предметов** (9 категорий, EN/RU, `aliases`, `not_aliases`, сложность) и **9 достижений**.
- Живой E2E-прогон (`node scripts/e2e-test.mjs`): регистрация 4 реальных аккаунтов, запрет изменения рейтинга через RLS, запрет доступа к админке, друзья и приглашения, автостарт лобби `1v1` и `2v2`, атомарный матчмейкинг `ffa4`, скрытие предмета до окончания отсчёта, `NOT IN MY HOME`, отклонение неверного фото и дубликата SHA-256, ничья `<750 мс`, идемпотентный `tick_match`, защита от начисления Elo в `mock`-режиме, реальный расчёт Elo, статистика предметов, 9 категорий и разблокировка достижений.

**Требует внешней настройки владельцем:**
- Создать облачный проект Supabase и прописать `app/.env` (см. [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)).
- Задать реальный `OPENAI_API_KEY` или `GEMINI_API_KEY` в секретах Supabase Edge Functions (без ключа работает только dev-валидатор `mock` без рейтинга).
- Подключить OAuth для Google Sign-In и Sign in with Apple (если нужны в дополнение к Email+пароль).
- Подключить `pg_cron` для ежедневного запуска автоудаления фото старше 30 дней.

## Ограничения честности и сетевых задержек
- Сервер — единственный источник истины по счёту, времени и Elo.
- Клиент использует монотонный таймер `performance.now()` и NTP-синхронизацию; сервер отклоняет нереалистичные смещения.
- При разнице результатов `<750 мс` раунд считается ничьей, чтобы сетевой пинг не создавал ложного победителя.
- Абсолютной защиты от читинга (например, съёмки картинки с второго монитора) гарантировать нельзя — промпт AI просит отклонять экраны и распечатки (`SCREEN_OR_PRINT_DETECTED`), а SHA-256 блокирует повторную отправку файла, но для соревновательных турниров в будущем возможна дополнительная модерация подозрительных отметок (`submissions.suspicious = true`).

## Быстрый старт на телефоне
См. подробную инструкцию в [docs/TESTING_TWO_PLAYERS.md](docs/TESTING_TWO_PLAYERS.md).
```bash
cd app
cp .env.example .env
npm install
npx expo start
```
Для сборки тестового Android APK:
```bash
cd app
npx eas-cli@latest build --profile preview --platform android
```
