export interface RandomIdentity {
  username: string;
  displayName: string;
}

const PRESET_HANDLES = [
  'couch_potato',
  'lazy_snail',
  'burnt_toast',
  'spoon_loser',
  'slow_turtle',
  'milk_spiller',
  'empty_fridge',
  'lost_remote',
  'sock_bandit',
  'cold_coffee',
  'floor_gremlin',
  'crumb_hunter',
  'nap_champion',
  'wrong_button',
  'stale_bread',
  'wifi_thief',
  'late_again',
  'broken_alarm',
  'panic_clicker',
  'dust_bunny',
  'butter_fingers',
  'soggy_cereal',
  'bench_warmer',
  'toilet_hero',
  'snore_master',
  'soup_spiller',
  'fart_ninja',
  'poop_checker',
  'messy_desk',
  'no_socks_pro',
  'blind_mole',
  'zero_luck',
  'sleepy_slug',
  'sad_kettle',
  'crumb_king',
  'lost_keys',
  'burnt_noodle',
  'lazy_potato',
  'flat_tire',
  'slow_motion',
  'oops_my_bad',
  'afk_goblin',
  'dead_battery',
  'no_gps_hero',
  'chair_spinner',
  'snack_bandit',
  'fridge_raider',
  'pillow_hog',
  'snooze_boss',
  'missed_turn',
  'dry_sponge',
  'bent_fork',
  'warm_milk',
  'damp_towel',
  'squeaky_shoe',
  'blank_stare',
  'loud_yawn',
  'tiny_brain',
  'weak_wifi',
  'left_on_read',
] as const;

const ADJECTIVES = [
  'lazy',
  'burnt',
  'soggy',
  'stale',
  'sleepy',
  'clumsy',
  'broken',
  'empty',
  'lost',
  'cold',
  'messy',
  'blind',
  'slow',
  'panic',
  'zero',
  'damp',
  'flat',
  'sad',
  'noisy',
  'grumpy',
  'dusty',
  'sneaky',
  'shaky',
  'derpy',
  'salty',
  'dizzy',
  'foggy',
  'leaky',
  'squeaky',
  'wobbly',
  'awkward',
  'bored',
] as const;

const NOUNS = [
  'potato',
  'snail',
  'toast',
  'spoon',
  'turtle',
  'fridge',
  'remote',
  'sock',
  'coffee',
  'gremlin',
  'crumb',
  'button',
  'bread',
  'alarm',
  'bunny',
  'cereal',
  'slug',
  'kettle',
  'mole',
  'noodle',
  'waffle',
  'pillow',
  'sponge',
  'goblin',
  'wifi',
  'chair',
  'towel',
  'slipper',
  'pan',
  'fork',
  'teacup',
  'duck',
  'pigeon',
  'raccoon',
  'hamster',
  'lamp',
] as const;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function cap(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Generates a clean, valid (`^[a-z0-9_]{3,20}$`) funny self-roasting username
 * paired with a readable display name.
 */
export function generateRandomIdentity(): RandomIdentity {
  const num = 10 + Math.floor(Math.random() * 90);
  if (Math.random() < 0.55) {
    const base = pick(PRESET_HANDLES);
    const withNum = Math.random() < 0.45 && `${base}_${num}`.length <= 20 ? `${base}_${num}` : base;
    const username = withNum.slice(0, 20).replace(/_+$/, '');
    const displayName = base.split('_').map(cap).join(' ');
    return { username, displayName };
  }

  const adj = pick(ADJECTIVES);
  const noun = pick(NOUNS);
  const rawUsername = `${adj}_${noun}_${num}`;
  const username = rawUsername.slice(0, 20).replace(/_+$/, '');
  const displayName = `${cap(adj)} ${cap(noun)}`;
  return { username, displayName };
}
