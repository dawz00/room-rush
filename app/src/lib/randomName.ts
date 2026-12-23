export interface RandomIdentity {
  username: string;
  displayName: string;
}

const ADJECTIVES = [
  'turbo',
  'sneaky',
  'speedy',
  'disco',
  'cosmic',
  'lucky',
  'mega',
  'ninja',
  'sunny',
  'wild',
  'happy',
  'hyper',
  'zoomy',
  'jazzy',
  'crispy',
  'brave',
  'sparky',
  'quirky',
  'fuzzy',
  'swift',
] as const;

const NOUNS = [
  'spoon',
  'mug',
  'toast',
  'kettle',
  'broom',
  'pillow',
  'panda',
  'fox',
  'lamp',
  'sock',
  'teacup',
  'sponge',
  'waffle',
  'otter',
  'slipper',
  'clock',
  'toaster',
  'towel',
  'cat',
  'rocket',
] as const;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function cap(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Generates a clean, valid (`^[a-z0-9_]{3,20}$`) funny username
 * paired with a readable display name.
 */
export function generateRandomIdentity(): RandomIdentity {
  const adj = pick(ADJECTIVES);
  const noun = pick(NOUNS);
  const num = 10 + Math.floor(Math.random() * 90);
  const rawUsername = `${adj}_${noun}_${num}`;
  const username = rawUsername.slice(0, 20).replace(/_+$/, '');
  const displayName = `${cap(adj)} ${cap(noun)}`;
  return { username, displayName };
}
