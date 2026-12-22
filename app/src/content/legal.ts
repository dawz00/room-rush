import type { Language } from '@/lib/types';

export type LegalSlug = 'privacy' | 'terms' | 'community';

interface LegalDoc {
  title: string;
  updated: string;
  sections: { heading: string; body: string }[];
}

const LEGAL_CONTENT: Record<Language, Record<LegalSlug, LegalDoc>> = {
  en: {
    privacy: {
      title: 'Privacy Policy',
      updated: 'Updated December 2026',
      sections: [
        {
          heading: '1. Camera & Photos',
          body: 'ROOM RUSH opens your camera only when you tap "FOUND IT — OPEN CAMERA" during an active match. We never record continuous video or access your camera in the background, and there is no photo gallery picker. Photos are resized (max 1024 px) and sent over HTTPS solely for AI item verification.',
        },
        {
          heading: '2. Photo Privacy & Retention',
          body: 'Your verification photos are stored privately and are never shown to opponents or publicly. Photos are automatically deleted after 30 days. Do not photograph documents, screens displaying personal data, or other people.',
        },
        {
          heading: '3. Location Data',
          body: 'ROOM RUSH does not collect or require precise GPS location data.',
        },
        {
          heading: '4. Account & Deletion',
          body: 'We store your account email/OAuth ID, username, avatar key, ratings, match results, and notification preferences. When you delete your account in Settings → Delete Account, your photos, profile, and auth record are permanently deleted.',
        },
        {
          heading: '5. Contact',
          body: 'Questions about privacy or data deletion? Email support@roomrush.app.',
        },
      ],
    },
    terms: {
      title: 'Terms of Service',
      updated: 'Updated December 2026',
      sections: [
        {
          heading: '1. Fair Play',
          body: 'Matches must be played honestly using real household objects. Submitting photos of screens, printed images, or repeated photos is prohibited and results in rejection or account suspension.',
        },
        {
          heading: '2. Safety First',
          body: 'Play safely inside your home. Watch your step and never climb, run dangerously, or damage property during a countdown. ROOM RUSH is not responsible for accidents caused while playing.',
        },
        {
          heading: '3. Accounts & Ranking',
          body: 'You are responsible for keeping your login secure. Username changes are limited to once every 30 days. Test-mode matches do not affect ranked ratings.',
        },
        {
          heading: '4. Enforcement',
          body: 'We may suspend or ban accounts that violate these terms, abuse players, or attempt to manipulate matchmaking and AI verification.',
        },
      ],
    },
    community: {
      title: 'Community Guidelines',
      updated: 'Updated December 2026',
      sections: [
        {
          heading: '1. Respect Opponents',
          body: 'Keep usernames, display names, and match reactions respectful. Harassment, hate speech, and offensive profiles are not tolerated.',
        },
        {
          heading: '2. Keep Photos Safe',
          body: 'Only photograph the requested everyday item. Never submit explicit content, personal documents, payment cards, or photos of people.',
        },
        {
          heading: '3. Reports & Blocks',
          body: 'You can block any player from their profile or report misconduct directly from match results or player profiles. Our moderation team reviews every report.',
        },
      ],
    },
  },
  ru: {
    privacy: {
      title: 'Политика конфиденциальности',
      updated: 'Обновлено: декабрь 2026',
      sections: [
        {
          heading: '1. Камера и фотографии',
          body: 'ROOM RUSH открывает камеру только после нажатия кнопки «НАШЁЛ — ОТКРЫТЬ КАМЕРУ» во время матча. Приложение не записывает видео и не работает с камерой в фоне, загрузка из галереи отключена. Фото сжимаются (до 1024 px) и отправляются по HTTPS только для проверки предмета ИИ.',
        },
        {
          heading: '2. Приватность и хранение фото',
          body: 'Снимки хранятся приватно и не показываются соперникам. Все фото автоматически удаляются через 30 дней. Не снимайте документы, экраны с личными данными и людей.',
        },
        {
          heading: '3. Геолокация',
          body: 'ROOM RUSH не запрашивает и не собирает точную GPS-геолокацию.',
        },
        {
          heading: '4. Аккаунт и удаление данных',
          body: 'Мы храним email/идентификатор входа, юзернейм, выбранный аватар, рейтинг, результаты матчей и настройки уведомлений. При удалении аккаунта (Настройки → Удалить аккаунт) ваши фото, профиль и учётная запись удаляются навсегда.',
        },
        {
          heading: '5. Контакты',
          body: 'По вопросам приватности пишите на support@roomrush.app.',
        },
      ],
    },
    terms: {
      title: 'Условия использования',
      updated: 'Обновлено: декабрь 2026',
      sections: [
        {
          heading: '1. Честная игра',
          body: 'Снимайте только реальные домашние предметы. Фото с экранов, распечаток или повторные снимки запрещены и приводят к отклонению или блокировке.',
        },
        {
          heading: '2. Безопасность',
          body: 'Играйте аккуратно и смотрите под ноги. Не рискуйте здоровьем и не портите вещи ради таймера.',
        },
        {
          heading: '3. Аккаунты и рейтинг',
          body: 'Юзернейм можно менять не чаще одного раза в 30 дней. Тестовые матчи не влияют на рейтинг.',
        },
        {
          heading: '4. Модерация',
          body: 'Нарушение правил, оскорбления или попытки обойти проверку ИИ могут привести к бану аккаунта.',
        },
      ],
    },
    community: {
      title: 'Правила сообщества',
      updated: 'Обновлено: декабрь 2026',
      sections: [
        {
          heading: '1. Уважайте соперников',
          body: 'Используйте корректные имена и юзернеймы. Оскорбления и токсичное поведение запрещены.',
        },
        {
          heading: '2. Безопасные снимки',
          body: 'Фотографируйте только нужный предмет. Запрещён небезопасный контент, документы, банковские карты и люди.',
        },
        {
          heading: '3. Жалобы и блокировки',
          body: 'Вы можете заблокировать любого игрока или отправить жалобу прямо из результатов матча или профиля.',
        },
      ],
    },
  },
};

export function getLegalDoc(slug: string | undefined, lang: Language): LegalDoc {
  const safeSlug: LegalSlug =
    slug === 'terms' || slug === 'community' ? slug : 'privacy';
  return LEGAL_CONTENT[lang][safeSlug];
}
