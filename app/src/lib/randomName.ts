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
