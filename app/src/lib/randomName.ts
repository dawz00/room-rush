export interface RandomIdentity {
  username: string;
  displayName: string;
}

const PRESET_HANDLES = [
  'skill_issue_pro',
  'free_elo_donor',
  'too_lazy_to_type',
  'zero_skill_noob',
  'mom_plays_better',
  'i_lose_to_bots',
  'afk_all_match',
  'hardstuck_noob',
  'bronze_forever',
  'missed_the_spoon',
  'lag_excuse_guy',
  'cried_at_0_3',
  'gave_up_round_1',
  'bottom_frag_king',
  'zero_wins_andy',
  'borrowed_wifi',
  'potato_aim_noob',
  'forgot_to_run',
  'certified_clown',
  'uninstall_now',
  'trash_can_hero',
  'blind_speedrunner',
  'no_brain_cell',
  'slowpoke_noob',
  'carried_by_luck',
  'panic_merchant',
  'worst_in_lobby',
  'clicked_wrong',
  'dead_last_again',
  'noob_detected',
  'zero_iq_rush',
  'scared_of_spoons',
  'fake_pro_player',
  'permanent_rookie',
  'lost_to_a_mug',
  'nap_taker_noob',
  'afk_champion',
  'blamed_the_lag',
  'cant_find_keys',
  'send_help_noob',
] as const;

const ADJECTIVES = [
  'hardstuck',
  'washed',
  'zero_iq',
  'no_skill',
  'carried',
  'panic',
  'afk',
  'laggy',
  'blind',
  'tilted',
  'bronze',
  'potato',
  'clueless',
  'fake_pro',
  'bottom',
  'slow',
  'doomed',
  'lost',
  'desperate',
  'borrowed',
  'salty',
  'shaky',
  'rusty',
  'certified',
] as const;

const NOUNS = [
  'noob',
  'clown',
  'donor',
  'merchant',
  'rookie',
  'bot',
  'feeder',
  'loser',
  'casual',
  'tourist',
  'potato',
  'npc',
  'bench',
  'andy',
  'excuse',
  'intern',
  'spectator',
  'anchor',
  'gambler',
  'choker',
  'snail',
  'target',
  'dummy',
  'legend',
] as const;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function cap(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Generates a clean, valid (`^[a-z0-9_]{3,20}$`) punchy sarcastic self-roasting
 * username paired with a readable display name.
 */
export function generateRandomIdentity(): RandomIdentity {
  const num = 10 + Math.floor(Math.random() * 90);
  if (Math.random() < 0.65) {
    const base = pick(PRESET_HANDLES);
    const withNum = Math.random() < 0.35 && `${base}_${num}`.length <= 20 ? `${base}_${num}` : base;
    const username = withNum.slice(0, 20).replace(/_+$/, '');
    const displayName = base.split('_').map(cap).join(' ');
    return { username, displayName };
  }

  const adj = pick(ADJECTIVES);
  const noun = pick(NOUNS);
  const combined = `${adj}_${noun}`;
  const rawUsername = combined.length + 3 <= 20 ? `${combined}_${num}` : combined;
  const username = rawUsername.slice(0, 20).replace(/_+$/, '');
  const displayName = `${adj.split('_').map(cap).join(' ')} ${cap(noun)}`;
  return { username, displayName };
}

export interface RandomClub {
  name: string;
  tag: string;
  icon: string;
  description: string;
}

const CLUB_PRESETS_RU: readonly RandomClub[] = [
  { name: 'Бригада Тормозов', tag: 'BRUH', icon: '🐌', description: 'Ищем ложку с 2019 года и всё ещё проигрываем.' },
  { name: 'Клуб Криворуких', tag: 'LMAO', icon: '🤡', description: 'Мы не читеры, мы просто не видим предметы в упор.' },
  { name: 'Шайка Тупиц', tag: 'NOOB', icon: '🥔', description: 'Одна извилина на весь клан, и та сейчас спит.' },
  { name: 'Отряд Овощей', tag: 'VEG', icon: '🥦', description: 'Заходим в матч, теряемся в коридоре, плачем.' },
  { name: 'Сборная Дно', tag: 'DNO', icon: '🗑️', description: 'Поднимаем чужой рейтинг бесплатно 24/7.' },
  { name: 'Толпа Лузеров', tag: 'LSR', icon: '💀', description: 'Наши мамы нашли бы пульт быстрее, чем мы.' },
  { name: 'Амбассадоры Лага', tag: 'LAG', icon: '📶', description: 'Клянёмся, что это вай-фай, а не кривые руки.' },
  { name: 'Свидетели Носка', tag: 'SOCK', icon: '🧦', description: 'Проиграли кружке. Две минуты искали ложку в руке.' },
  { name: 'Орден Клоунов', tag: 'CLWN', icon: '🎪', description: 'Выигрываем только когда соперник уснул.' },
  { name: 'Пенсионеры Спидрана', tag: 'SLOW', icon: '🐢', description: 'Среднее время поиска: примерно до следующего вторника.' },
  { name: 'Короли Фейла', tag: 'FAIL', icon: '💥', description: '3 фотки стены подряд — наш фирменный стиль.' },
  { name: 'Бездари XXI Века', tag: 'ZERO', icon: '🚫', description: 'Ноль побед, ноль стыда, сто процентов пафоса.' },
  { name: 'Пожиратели Минусов', tag: 'RIP', icon: '⚰️', description: 'Едим минусовой MMR на завтрак, обед и ужин.' },
  { name: 'Трофейные Нубы', tag: 'BOTS', icon: '🤖', description: 'Официальные спонсоры чужих победных серий.' },
  { name: 'Секта Пустого Лба', tag: 'BONG', icon: '🫠', description: 'Ищем зарядку в темноте с выключенным фонариком.' },
  { name: 'Диванные Инвалиды', tag: 'SOFA', icon: '🛋️', description: 'Бегаем только к холодильнику, и то по праздникам.' },
];

const CLUB_PRESETS_EN: readonly RandomClub[] = [
  { name: 'Certified Clowns', tag: 'CLWN', icon: '🤡', description: 'One shared brain cell and it is currently AFK.' },
  { name: 'Spoon Losers', tag: 'LSR', icon: '🥄', description: 'Searching for a spoon since 2019 and still losing.' },
  { name: 'Zero Brain Squad', tag: 'ZIQ', icon: '🥔', description: 'We donate free MMR to strangers 24/7.' },
  { name: 'Trash Can Heroes', tag: 'TRSH', icon: '🗑️', description: 'Three blurry wall photos in a row is our tactic.' },
  { name: 'Lag Excuse Club', tag: 'LAG', icon: '📶', description: 'We swear it was WiFi and not terrible eyes.' },
  { name: 'Dead Last Gang', tag: 'LAST', icon: '💀', description: 'Our moms find the TV remote faster than us.' },
  { name: 'Permanent Rookies', tag: 'RKE', icon: '🐢', description: 'Average find time: sometime next Tuesday.' },
  { name: 'Crying At 0-3', tag: 'CRY', icon: '😭', description: 'We win only when the opponent falls asleep.' },
  { name: 'Lost To A Mug', tag: 'MUG', icon: '☕', description: 'Zero wins, zero shame, maximum ego.' },
  { name: 'Bottom Feeders', tag: 'BOT', icon: '🤖', description: 'Official sponsors of other players win streaks.' },
  { name: 'Sofa Potatoes', tag: 'SOFA', icon: '🛋️', description: 'We only sprint toward the fridge on weekends.' },
  { name: 'No Skill Mafia', tag: 'NSM', icon: '🎪', description: 'Walked into a door looking for a toothbrush.' },
  { name: 'Borrowed WiFi', tag: 'WIFI', icon: '📡', description: 'Playing on 1 bar from the neighbor bathroom.' },
  { name: 'Panic Merchants', tag: 'PNC', icon: '🫠', description: 'Screaming in the kitchen over a fork.' },
];

export function generateRandomClub(lang: 'en' | 'ru'): RandomClub {
  const pool = lang === 'ru' ? CLUB_PRESETS_RU : CLUB_PRESETS_EN;
  return pick(pool);
}

