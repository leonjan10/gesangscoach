import { describe, expect, it } from 'vitest';
import { discoverArtists, recommendSongs, tasteScore, vocalFit, type TasteInput } from './finder';
import { emptyProfile } from '../data/db';

const taste: TasteInput = { artists: ['Ed Sheeran'], genres: ['emotional'], liked: new Set(), disliked: new Set() };

function profile(cl: number, ch: number, lo: number, hi: number) {
  const p = emptyProfile();
  p.range = { comfortLow: cl, comfortHigh: ch, lowest: lo, highest: hi };
  return p;
}

describe('song finder', () => {
  it('fits a song inside the comfortable range in original key', () => {
    const f = vocalFit(50, 62, profile(48, 64, 43, 69), { low: 48, high: 60 });
    expect(f.category).toBe('passt');
    expect(f.transpose).toBe(0);
  });

  it('suggests a transposition when needed', () => {
    const f = vocalFit(53, 66, profile(48, 62, 43, 67), { low: 48, high: 60 });
    expect(f.category).toBe('passt');
    expect(f.transpose).toBeLessThan(0);
  });

  it('marks too-wide songs as long-term goal or excludes them', () => {
    const f = vocalFit(45, 72, profile(50, 60, 47, 64), { low: 48, high: 60 });
    expect(f.category === 'ziel' || f.category === null).toBe(true);
  });

  it('uses taste: liked artist scores high, similar artist is "new for you"', () => {
    const base = { id: 'x', tags: ['pop'], low: 50, high: 60, demands: [], difficulty: 2, estimated: true };
    expect(tasteScore({ ...base, title: 'a', artist: 'Ed Sheeran' }, taste).score).toBeGreaterThan(0.9);
    const sim = tasteScore({ ...base, title: 'b', artist: 'Passenger' }, taste);
    expect(sim.score).toBeGreaterThan(0.7);
    expect(sim.why).toContain('neu für dich');
  });

  it('never recommends songs only because they fit the range', () => {
    const recs = recommendSongs(profile(40, 80, 36, 84), { artists: [], genres: ['klassiker'], liked: new Set(), disliked: new Set() }, { low: 48, high: 60 });
    expect(recs.every((r) => r.taste >= 0.3)).toBe(true);
    expect(recs.length).toBeLessThan(10);
  });

  it('respects dislikes', () => {
    const recs = recommendSongs(profile(45, 66, 40, 70), { ...taste, disliked: new Set(['ed-sheeran-perfect']) }, { low: 48, high: 60 });
    expect(recs.find((r) => r.song.id === 'ed-sheeran-perfect')).toBeUndefined();
  });

  it('discovers similar artists', () => {
    const d = discoverArtists(['Ed Sheeran', 'Calum Scott']);
    expect(d.map((x) => x.name)).toContain('Lewis Capaldi');
    expect(d.map((x) => x.name)).not.toContain('Ed Sheeran');
  });
});
