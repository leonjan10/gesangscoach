/**
 * Local song finder: combines music taste and vocal fit. No external API.
 *
 * taste (0..1): liked artists, similar artists (1 hop), genre/tag overlap,
 *               explicit like/dislike feedback.
 * vocal fit:    best transposition (−5..+5 semitones, plus octave shift)
 *               relative to the comfortable and the extreme range.
 */
import type { SkillKey, VoiceProfile } from '../data/types';
import { midiToName } from '../audio/music';
import { ARTISTS, CATALOG, DEMAND_LABELS, type CatalogSong, type Demand } from './catalog';

export type FitCategory = 'passt' | 'machbar' | 'schwaechen' | 'ziel';

export const CATEGORY_LABELS: Record<FitCategory, { title: string; text: string }> = {
  passt: { title: 'Passt gut zu deiner Stimme', text: 'Liegt in deinem bequemen Bereich – solltest du schon gut singen können.' },
  machbar: { title: 'Mit etwas Übung machbar', text: 'Fordert dich leicht heraus, liegt aber in Reichweite.' },
  schwaechen: { title: 'Trainiert gezielt deine Schwächen', text: 'Machbar und fordert genau das, woran du arbeitest.' },
  ziel: { title: 'Langfristiges Ziel', text: 'Noch zu anspruchsvoll – mit weiterer Entwicklung erreichbar.' },
};

export interface SongCandidate {
  id: string;
  title: string;
  artist: string;
  tags: string[];
  low: number;
  high: number;
  demands: Demand[];
  difficulty: number;
  estimated: boolean;
  isUserSong?: boolean;
}

export interface SongRec {
  song: SongCandidate;
  category: FitCategory;
  taste: number;
  transpose: number;
  reasons: string[];
  score: number;
}

export interface TasteInput {
  artists: string[];
  genres: string[];
  liked: Set<string>;
  disliked: Set<string>;
}

const norm = (s: string) => s.toLowerCase().trim();

export function tasteScore(song: SongCandidate, t: TasteInput): { score: number; why: string | null } {
  if (t.disliked.has(song.id)) return { score: 0, why: null };
  const liked = new Set(t.artists.map(norm));
  const artistNames = song.artist.split(/\s*(?:&|feat\.?|,)\s*/).map(norm);
  if (t.liked.has(song.id)) return { score: 1, why: 'Von dir als „gefällt mir“ markiert' };
  if (artistNames.some((a) => liked.has(a)) || liked.has(norm(song.artist)))
    return { score: 0.95, why: `Von ${song.artist}, den du magst` };
  const info = ARTISTS.find((a) => norm(a.name) === norm(song.artist));
  const similarTo = ARTISTS.filter((a) => liked.has(norm(a.name)) && a.similar.some((s) => norm(s) === norm(song.artist))).map((a) => a.name);
  const reverse = info?.similar.filter((s) => liked.has(norm(s))) ?? [];
  const sim = [...new Set([...similarTo, ...reverse])];
  const genres = new Set(t.genres.map(norm));
  const overlap = song.tags.filter((g) => genres.has(norm(g)));
  const tagScore = song.tags.length ? overlap.length / Math.min(3, song.tags.length) : 0;
  let score = Math.min(1, tagScore) * 0.6;
  let why: string | null = overlap.length ? `Passt zu deinem Geschmack (${overlap.slice(0, 2).join(', ')})` : null;
  if (sim.length) {
    score = Math.max(score, 0.75 + Math.min(0.15, tagScore * 0.15));
    why = `Ähnlich wie ${sim.slice(0, 2).join(' und ')} – neu für dich`;
  }
  return { score, why };
}

export interface VoiceFit {
  category: FitCategory | null;
  transpose: number;
  overflow: number; // semitones beyond comfort (0 = inside)
}

export function vocalFit(low: number, high: number, p: VoiceProfile, fallback: { low: number; high: number }): VoiceFit {
  const cl = p.range.comfortLow ?? fallback.low;
  const ch = p.range.comfortHigh ?? fallback.high;
  const el = p.range.lowest ?? cl - 3;
  const eh = p.range.highest ?? ch + 3;
  let best: VoiceFit = { category: null, transpose: 0, overflow: 99 };
  let bestCost = Infinity;
  for (const oct of [0, -12, 12]) {
    for (let t = -5; t <= 5; t++) {
      const sh = oct + t;
      const lo = low + sh;
      const hi = high + sh;
      const overflow = Math.max(0, cl - lo) + Math.max(0, hi - ch);
      const extremeOverflow = Math.max(0, el - lo) + Math.max(0, hi - eh);
      let category: FitCategory | null;
      if (overflow <= 1) category = 'passt';
      else if (extremeOverflow === 0 && overflow <= 4) category = 'machbar';
      else if (extremeOverflow <= 4) category = 'ziel';
      else category = null;
      if (!category) continue;
      // prefer: fits comfort > original key > small transposition > octave shift
      const cost = overflow * 10 + extremeOverflow * 30 + Math.abs(t) * 1.5 + (oct ? 4 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = { category, transpose: sh, overflow };
      }
    }
  }
  return best;
}

const DEMAND_SKILL: Partial<Record<Demand, SkillKey>> = {
  halten: 'stability',
  beweglichkeit: 'agility',
  rhythmus: 'rhythm',
  umfang: 'range',
  dynamik: 'dynamics',
  falsett: 'transitions',
  'hohe-lage': 'range',
};

export function recommendSongs(
  p: VoiceProfile,
  taste: TasteInput,
  fallback: { low: number; high: number },
  extra: SongCandidate[] = [],
): SongRec[] {
  const all: SongCandidate[] = [...CATALOG.map((s: CatalogSong) => ({ ...s, estimated: true })), ...extra];
  const weak = new Set(
    (Object.entries(p.skills) as [SkillKey, { score: number }][]).filter(([, v]) => v.score < 60).map(([k]) => k),
  );
  const out: SongRec[] = [];
  for (const song of all) {
    const t = tasteScore(song, taste);
    // never recommend purely because of range: require some taste signal
    if (t.score < 0.3 && !song.isUserSong) continue;
    const fit = vocalFit(song.low, song.high, p, fallback);
    if (!fit.category) continue;
    let category = fit.category;
    const trainsWeak = song.demands.filter((d) => DEMAND_SKILL[d] && weak.has(DEMAND_SKILL[d]!));
    if ((category === 'passt' || category === 'machbar') && trainsWeak.length && song.difficulty <= 4) category = 'schwaechen';
    if (song.difficulty >= 5 && category === 'passt') category = 'machbar';

    const reasons: string[] = [];
    if (t.why) reasons.push(t.why);
    const range = `${midiToName(song.low)}–${midiToName(song.high)}${song.estimated ? ' (geschätzt)' : ''}`;
    if (fit.transpose === 0) reasons.push(category === 'ziel' ? `Umfang ${range} geht über deinen bequemen Bereich hinaus` : `Umfang ${range} passt in Originaltonart`);
    else {
      const t2 = fit.transpose;
      const octave = Math.abs(t2) >= 7 ? ' (eine Oktave versetzt)' : '';
      const semis = Math.abs(t2) >= 7 ? t2 - Math.sign(t2) * 12 : t2;
      reasons.push(`Umfang ${range} – für dich ${semis === 0 ? 'in gleicher Tonart' : `${semis > 0 ? '+' : ''}${semis} Halbtöne`}${octave}`);
    }
    if (category === 'schwaechen') reasons.push(`Trainiert: ${trainsWeak.map((d) => DEMAND_LABELS[d]).join(', ')}`);
    if (category === 'ziel') reasons.push('Wird erreichbar, wenn dein Umfang wächst');
    const catWeight = { passt: 1, schwaechen: 0.95, machbar: 0.85, ziel: 0.6 }[category];
    out.push({ song, category, taste: t.score, transpose: fit.transpose, reasons, score: t.score * catWeight - fit.overflow * 0.02 });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Artists similar to liked ones that the user has not added yet. */
export function discoverArtists(likedArtists: string[]): { name: string; because: string[] }[] {
  const liked = new Set(likedArtists.map(norm));
  const found = new Map<string, Set<string>>();
  for (const a of ARTISTS) {
    if (!liked.has(norm(a.name))) continue;
    for (const s of a.similar) {
      if (liked.has(norm(s))) continue;
      if (!found.has(s)) found.set(s, new Set());
      found.get(s)!.add(a.name);
    }
  }
  return [...found.entries()].map(([name, b]) => ({ name, because: [...b] })).sort((a, b) => b.because.length - a.because.length);
}
