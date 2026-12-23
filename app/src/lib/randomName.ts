export interface RandomIdentity {
  username: string;
  displayName: string;
}

export interface RandomClub {
  name: string;
  tag: string;
  icon: string;
  description: string;
}

/**
 * Category 1: Player names — toilet humor, embarrassing habits, absurd insults & complete phrases.
 * Kept App Store / Google Play safe (no explicit sexual content, slurs, or hate speech).
 */
const PLAYER_PRESETS: readonly string[] = [
  'toilet_goblin',
  'basement_dweller',
  'stinky_sock_lord',
  'mud_puddle_king',
  'greasy_keyboard',
  'expired_yogurt',
  'wet_sleeve_enjoyer',
  'unwashed_spoon',
  'dumpster_racoon',
  'moldy_sandwich',
  'soggy_cereal_bro',
  'garlic_breath_pro',
  'smelly_sneaker',
  'clogged_drain',
  'leftover_noodle',
  'sweaty_palms_vip',
  'dust_bunny_boss',
  'plunger_specialist',
  'burnt_toast_hero',
  'crusty_mug_owner',
  'warm_mayo_fan',
  'leaky_faucet_guy',
  'floor_pizza_eater',
  'armpit_symphony',
  'unfolded_laundry',
  'crumb_collector',
  'dirty_dish_tower',
  'stain_ambassador',
  'broken_umbrella',
  'flat_soda_drinker',
  'onion_juice_sipper',
  'cold_soup_goblin',
  'lint_pocket_baron',
  'sticky_remote_guy',
  'missing_sock_thief',
  'bathroom_philosopher',
  'drain_hair_artist',
  'foggy_mirror_dude',
  'trash_bag_captain',
  'stale_bread_legend',
];

const PLAYER_ADJECTIVES: readonly string[] = [
  'stinky', 'moist', 'greasy', 'soggy', 'moldy', 'crusty', 'sweaty', 'sticky',
  'dusty', 'rusty', 'smelly', 'slimy', 'rancid', 'stale', 'lukewarm', 'clumsy',
  'broken', 'cursed', 'grumpy', 'leaky', 'fuzzy', 'funky', 'murky', 'boggy',
  'trashy', 'cheesy', 'gassy', 'bumpy', 'wobbly', 'messy',
];

const PLAYER_NOUNS: readonly string[] = [
  'goblin', 'gremlin', 'potato', 'raccoon', 'mop', 'sponge', 'plunger', 'bin',
  'sock', 'slipper', 'toad', 'snail', 'slug', 'pigeon', 'crumb', 'pudding',
  'mayo', 'pickle', 'onion', 'drain', 'bucket', 'broom', 'clown', 'noob',
  'troll', 'turnip', 'cabbage', 'waffle', 'noodle', 'pebble',
];

/**
 * Category 2: Randomizer forced titles — humiliating, absurd titles assigned when a player
 * skips choosing a nickname.
 */
const RANDOMIZER_PREFIXES: readonly string[] = [
  'spawned_in', 'cursed_by', 'failed_at', 'rejected_by', 'forgotten_in',
  'lost_inside', 'banned_from', 'haunted_by', 'owned_by', 'clowned_by',
  'roasted_by', 'stuck_inside', 'picked_from', 'dragged_from', 'fumbled_by',
  'unlucky_in', 'dropped_by', 'scared_of', 'blamed_by', 'replaced_by',
  'forced_into', 'trapped_in', 'defeated_by', 'mocked_by', 'outplayed_by',
];

const RANDOMIZER_TARGETS: readonly string[] = [
  'shame', 'rng', 'tutorial', 'lobby', 'bronze', 'kitchen', 'laundry', 'closet',
  'basement', 'hallway', 'pantry', 'mirror', 'trash', 'spoon', 'mug', 'broom',
  'toaster', 'kettle', 'pillow', 'blanket', 'mop', 'sponge', 'sofa', 'wifi',
  'gravity', 'timers', 'bots', 'shadows', 'puddles', 'crumbs',
];

/**
 * Category 3: Clan / Club names — ridiculous, gross-out, absurd group identities.
 */
const CLAN_PREFIXES_EN: readonly string[] = [
  'Moist', 'Soggy', 'Stinky', 'Greasy', 'Crusty', 'Moldy', 'Sweaty', 'Cursed',
  'Trashy', 'Dusty', 'Leaky', 'Rusty', 'Stale', 'Clumsy', 'Broke', 'Wobbly',
  'Slimy', 'Funky', 'Murky', 'Boggy', 'Grumpy', 'Rotten', 'Cheesy', 'Chaotic',
  'Feral', 'Sticky',
];

const CLAN_NOUNS_EN: readonly string[] = [
  'Goblins', 'Warriors', 'Potatoes', 'Raccoons', 'Plungers', 'Clowns', 'Noobs',
  'Buckets', 'Sponges', 'Gremlins', 'Snails', 'Pigeons', 'Mops', 'Turnips',
  'Crumbs', 'Socks', 'Slippers', 'Waffles', 'Pickles', 'Brooms', 'Trolls',
  'Legends', 'Rookies', 'Zombies', 'Ghosts', 'Bandits',
];

const CLAN_PREFIXES_RU: readonly string[] = [
  'Сырые', 'Вонючие', 'Жирные', 'Криворукие', 'Плесневелые', 'Потные', 'Тупые',
  'Мусорные', 'Пыльные', 'Ржавые', 'Чёрствые', 'Липкие', 'Склизкие', 'Мутные',
  'Убогие', 'Диванные', 'Ленивые', 'Дырявые', 'Кринжовые', 'Унылые', 'Сонные',
  'Шумные', 'Глухие', 'Слепые', 'Тормозные', 'Донные',
];

const CLAN_NOUNS_RU: readonly string[] = [
  'Гоблины', 'Воины', 'Овощи', 'Еноты', 'Вантузы', 'Клоуны', 'Нубы',
  'Вёдра', 'Губки', 'Гремлины', 'Улитки', 'Голуби', 'Швабры', 'Пельмени',
  'Крошки', 'Носки', 'Тапки', 'Вафли', 'Огурцы', 'Веники', 'Тролли',
  'Бездари', 'Лузеры', 'Зомби', 'Призраки', 'Тормоза',
];

const CLAN_DESCS_EN: readonly string[] = [
  'One shared brain cell and it is currently AFK.',
  'Searching for a spoon since 2019 and still losing.',
  'Three blurry wall photos in a row is our tactic.',
  'We swear it was WiFi and not terrible eyes.',
  'Our moms find the TV remote faster than us.',
  'Average find time: sometime next Tuesday.',
  'Official sponsors of other players win streaks.',
  'Zero wins, zero shame, maximum ego.',
];

const CLAN_DESCS_RU: readonly string[] = [
  'Одна извилина на весь клан, и та сейчас спит.',
  'Ищем ложку с 2019 года и всё ещё проигрываем.',
  'Три мутные фотки стены подряд — наш фирменный стиль.',
  'Клянёмся, что это вай-фай, а не кривые руки.',
  'Наши мамы нашли бы пульт быстрее, чем мы.',
  'Среднее время поиска: примерно до следующего вторника.',
  'Официальные спонсоры чужих победных серий.',
  'Ноль побед, ноль стыда, сто процентов пафоса.',
];

const CLAN_ICONS: readonly string[] = ['🤡', '🥔', '🐌', '🗑️', '💀', '🧦', '🪣', '🧹', '🫠', '🤖', '🐸', '🧻'];

const CLUB_PRESETS_RU: readonly RandomClub[] = [
  { name: 'Бригада Тормозов', tag: 'BRUH', icon: '🐌', description: 'Ищем ложку с 2019 года и всё ещё проигрываем.' },
  { name: 'Клуб Криворуких', tag: 'LMAO', icon: '🤡', description: 'Мы не читеры, мы просто не видим предметы в упор.' },
  { name: 'Шайка Тупиц', tag: 'NOOB', icon: '🥔', description: 'Одна извилина на весь клан, и та сейчас спит.' },
  { name: 'Отряд Овощей', tag: 'VEG', icon: '🥦', description: 'Заходим в матч, теряемся в коридоре, плачем.' },
  { name: 'Сборная Дно', tag: 'DNO', icon: '🗑️', description: 'Поднимаем чужой рейтинг бесплатно 24/7.' },
  { name: 'Толпа Лузеров', tag: 'LSR', icon: '💀', description: 'Наши мамы нашли бы пульт быстрее, чем мы.' },
  { name: 'Свидетели Носка', tag: 'SOCK', icon: '🧦', description: 'Проиграли кружке. Две минуты искали ложку в руке.' },
  { name: 'Орден Клоунов', tag: 'CLWN', icon: '🎪', description: 'Выигрываем только когда соперник уснул.' },
  { name: 'Короли Фейла', tag: 'FAIL', icon: '💥', description: '3 фотки стены подряд — наш фирменный стиль.' },
  { name: 'Пожиратели Минусов', tag: 'RIP', icon: '⚰️', description: 'Едим минусовой MMR на завтрак, обед и ужин.' },
];

const CLUB_PRESETS_EN: readonly RandomClub[] = [
  { name: 'Certified Clowns', tag: 'CLWN', icon: '🤡', description: 'One shared brain cell and it is currently AFK.' },
  { name: 'Toilet Warriors', tag: 'FLSH', icon: '🧻', description: 'Searching for a spoon since 2019 and still losing.' },
  { name: 'The Moist Mafia', tag: 'MST', icon: '🫠', description: 'Three blurry wall photos in a row is our tactic.' },
  { name: 'Trash Can Heroes', tag: 'TRSH', icon: '🗑️', description: 'We swear it was WiFi and not terrible eyes.' },
  { name: 'Dead Last Gang', tag: 'LAST', icon: '💀', description: 'Our moms find the TV remote faster than us.' },
  { name: 'Permanent Rookies', tag: 'RKE', icon: '🐢', description: 'Average find time: sometime next Tuesday.' },
  { name: 'Bottom Feeders', tag: 'BOT', icon: '🤖', description: 'Official sponsors of other players win streaks.' },
  { name: 'Lost To A Mug', tag: 'MUG', icon: '☕', description: 'Zero wins, zero shame, maximum ego.' },
];

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function cap(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Counts unique combinations supported per category (guaranteed >= 500 each). */
export const NAME_POOL_COUNTS = {
  player: PLAYER_PRESETS.length + PLAYER_ADJECTIVES.length * PLAYER_NOUNS.length,
  randomizer: RANDOMIZER_PREFIXES.length * RANDOMIZER_TARGETS.length,
  clan:
    Math.max(CLUB_PRESETS_EN.length, CLUB_PRESETS_RU.length) +
    Math.min(CLAN_PREFIXES_EN.length * CLAN_NOUNS_EN.length, CLAN_PREFIXES_RU.length * CLAN_NOUNS_RU.length),
} as const;

export function generateRandomIdentity(category: 'player' | 'randomizer' | 'any' = 'any'): RandomIdentity {
  const num = 10 + Math.floor(Math.random() * 90);
  const chosen = category === 'any' ? (Math.random() < 0.5 ? 'player' : 'randomizer') : category;

  if (chosen === 'randomizer') {
    const pfx = pick(RANDOMIZER_PREFIXES);
    const tgt = pick(RANDOMIZER_TARGETS);
    const base = `${pfx}_${tgt}`;
    const raw = base.length + 3 <= 20 ? `${base}_${num}` : base;
    const username = raw.slice(0, 20).replace(/_+$/, '');
    const displayName = `${pfx.split('_').map(cap).join(' ')} ${cap(tgt)}`;
    return { username, displayName };
  }

  if (Math.random() < 0.4) {
    const base = pick(PLAYER_PRESETS);
    const withNum = Math.random() < 0.35 && `${base}_${num}`.length <= 20 ? `${base}_${num}` : base;
    const username = withNum.slice(0, 20).replace(/_+$/, '');
    const displayName = base.split('_').map(cap).join(' ');
    return { username, displayName };
  }

  const adj = pick(PLAYER_ADJECTIVES);
  const noun = pick(PLAYER_NOUNS);
  const combined = `${adj}_${noun}`;
  const rawUsername = combined.length + 3 <= 20 ? `${combined}_${num}` : combined;
  const username = rawUsername.slice(0, 20).replace(/_+$/, '');
  const displayName = `${cap(adj)} ${cap(noun)}`;
  return { username, displayName };
}

export function generateRandomClub(lang: 'en' | 'ru'): RandomClub {
  const presets = lang === 'ru' ? CLUB_PRESETS_RU : CLUB_PRESETS_EN;
  if (Math.random() < 0.3) {
    return pick(presets);
  }
  const prefixes = lang === 'ru' ? CLAN_PREFIXES_RU : CLAN_PREFIXES_EN;
  const nouns = lang === 'ru' ? CLAN_NOUNS_RU : CLAN_NOUNS_EN;
  const descs = lang === 'ru' ? CLAN_DESCS_RU : CLAN_DESCS_EN;
  const p = pick(prefixes);
  const n = pick(nouns);
  const rawName = `${p} ${n}`.slice(0, 24).trim();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const tag =
    lang === 'en'
      ? (p.slice(0, 2) + n.slice(0, 2)).toUpperCase().replace(/[^A-Z]/g, '') || 'NOOB'
      : Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  return {
    name: rawName,
    tag: tag.slice(0, 6),
    icon: pick(CLAN_ICONS),
    description: pick(descs),
  };
}
