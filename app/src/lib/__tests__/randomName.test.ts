import { describe, expect, it } from 'vitest';
import { generateRandomClub, generateRandomIdentity, NAME_POOL_COUNTS } from '../randomName';

describe('randomName generator', () => {
  it('supports at least 500 unique combinations per category', () => {
    expect(NAME_POOL_COUNTS.player).toBeGreaterThanOrEqual(500);
    expect(NAME_POOL_COUNTS.randomizer).toBeGreaterThanOrEqual(500);
    expect(NAME_POOL_COUNTS.clan).toBeGreaterThanOrEqual(500);
  });

  it('generates valid player usernames', () => {
    for (let i = 0; i < 40; i += 1) {
      const id = generateRandomIdentity('player');
      expect(id.username).toMatch(/^[a-z0-9_]{3,20}$/);
      expect(id.displayName.length).toBeGreaterThan(2);
    }
  });

  it('generates valid randomizer titles', () => {
    for (let i = 0; i < 40; i += 1) {
      const id = generateRandomIdentity('randomizer');
      expect(id.username).toMatch(/^[a-z0-9_]{3,20}$/);
      expect(id.displayName.length).toBeGreaterThan(2);
    }
  });

  it('generates valid RU and EN clubs', () => {
    for (const lang of ['ru', 'en'] as const) {
      for (let i = 0; i < 20; i += 1) {
        const club = generateRandomClub(lang);
        expect(club.name.length).toBeGreaterThanOrEqual(3);
        expect(club.name.length).toBeLessThanOrEqual(24);
        expect(club.tag).toMatch(/^[A-Z0-9]{2,6}$/);
        expect(club.description.length).toBeGreaterThan(5);
      }
    }
  });
});
