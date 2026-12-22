# Настройка Supabase и Vision AI для ROOM RUSH

Бэкенд полностью готов к переносу в облачный проект Supabase (Free Tier — **0 €/мес** для старта и первых игроков).

## 1. Создание облачного проекта Supabase
1. Зайдите на [supabase.com](https://supabase.com) → **New Project**.
2. Выберите регион поближе к игрокам (например, `eu-central-1` / Frankfurt для Европы и Болгарии).
3. Сохраните пароль базы данных (не коммитьте его в Git).

## 2. Применение схемы и 108 предметов
Из корня репозитория `room-rush`:
```bash
npx supabase login
npx supabase link --project-ref <ВАШ_PROJECT_REF>
npx supabase db push
```
Эта команда применит все 5 миграций:
- `20261222000001_schema.sql` — 20 таблиц и конфиг `app_config`
- `20261222000002_rls_and_storage.sql` — RLS, приватный бакет `round-photos`, правила Realtime Broadcast
- `20261222000003_game_rpcs.sql` — движок матчей (`1v1`, `2v2`, `ffa3`, `ffa4`), Elo, достижения, скип, античит
- `20261222000004_social_stats_admin_rpcs.sql` — друзья, лидерборды, статистика, админка, аналитика
- `20261222000005_seed_items_and_achievements.sql` — 108 бытовых предметов (EN/RU) и 9 достижений

> **Важно:** `supabase/seed.sql` намеренно не содержит фейковых игроков — таблица лидеров всегда честная.

## 3. Деплой Edge Functions и подключение AI-проверки фото
Выберите один из двух провайдеров (оба работают через `ImageVerificationService`):
- **Вариант 1 (OpenAI `gpt-4o-mini`):** ~0,001–0,003 € за фото (~1–3 € на 1 000 проверок).
- **Вариант 2 (Google Gemini `gemini-2.5-flash`):** ~0,0005–0,002 € за фото (есть бесплатный лимит на тест).

Задайте секреты **только на сервере** (в клиентский код ключи НЕ попадают):
```bash
npx supabase secrets set VISION_PROVIDER=gemini GEMINI_API_KEY=<ВАШ_КЛЮЧ> ALLOW_MOCK_VERIFICATION=false
# или для OpenAI:
npx supabase secrets set VISION_PROVIDER=openai OPENAI_API_KEY=<ВАШ_КЛЮЧ> ALLOW_MOCK_VERIFICATION=false

npx supabase functions deploy submit-photo --no-verify-jwt
npx supabase functions deploy delete-account --no-verify-jwt
```
> **Проверка безопасности:** функции сами валидируют Bearer JWT через `userClient.auth.getUser()`. Если в режиме разработки включить `ALLOW_MOCK_VERIFICATION=true`, каждая проверка пометит матч как `test_mode = true` — **рейтинг Elo за такие матчи не начисляется**.

## 4. Настройка приложения (`app/.env`)
Скопируйте `app/.env.example` в `app/.env`:
```env
EXPO_PUBLIC_SUPABASE_URL=https://<ВАШ_PROJECT_REF>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<ВАШ_PUBLISHABLE_OR_ANON_KEY>
```

## 5. Внешние провайдеры входа (для v2)
- **Email + пароль** работают сразу из коробки (в Supabase Auth → Email).
- **Google Sign-In:** Supabase Auth → Providers → Google (нужен OAuth Client ID в Google Cloud Console, redirect `roomrush://auth-callback`).
- **Sign in with Apple:** Supabase Auth → Providers → Apple (нужен платный Apple Developer Account, ~**92 €/год**).

## 6. Автоудаление фото через 30 дней
В базе уже готовы функции `public.get_expired_photo_paths()` и `public.mark_photos_deleted(uuid[])`. Для автоматической очистки исходных фото в продакшене подключите ежедневную задачу через `pg_cron` или scheduled Edge Function.

## 7. Назначение администратора
Права админа выдаются **только** через SQL-консоль Supabase:
```sql
insert into public.admins (user_id) values ('<UUID_ВАШЕГО_АККАУНТА>');
```
После этого в настройках приложения появится пункт **Admin Panel**.
