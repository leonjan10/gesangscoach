/**
 * Data model. Every stored record has `id` (UUID) and `updatedAt` (ms) so a
 * later sync (PC <-> phone) can merge by "last write wins" per record.
 */

export interface BaseRecord {
  id: string;
  updatedAt: number;
}

export type SkillKey =
  | 'accuracy' // Tonhöhengenauigkeit
  | 'stability' // Töne stabil halten
  | 'ear' // Gehör: Intervalle / Melodien nachsingen
  | 'breath' // Atemkontrolle (Haltedauer, Gleichmäßigkeit)
  | 'agility' // Beweglichkeit / schnelle Tonfolgen
  | 'range' // Umfang
  | 'transitions' // Registerübergänge / Glissando
  | 'rhythm' // Rhythmus
  | 'dynamics'; // Dynamik (Lautstärke kontrollieren)

export const SKILL_LABELS: Record<SkillKey, string> = {
  accuracy: 'Tonhöhengenauigkeit',
  stability: 'Stabilität',
  ear: 'Gehör & Nachsingen',
  breath: 'Atemkontrolle',
  agility: 'Beweglichkeit',
  range: 'Tonumfang',
  transitions: 'Übergänge',
  rhythm: 'Rhythmus',
  dynamics: 'Dynamik',
};

/** How trustworthy a value is – the UI shows this next to every metric. */
export type Reliability = 'gemessen' | 'geschätzt' | 'selbsteinschätzung';

export interface SkillScore {
  /** 0..100 */
  score: number;
  reliability: Reliability;
  /** number of data points behind the score */
  samples: number;
  updatedAt: number;
}

export interface VoiceRange {
  /** lowest reachable MIDI (gerade noch) */
  lowest: number | null;
  highest: number | null;
  /** comfortable, controlled range */
  comfortLow: number | null;
  comfortHigh: number | null;
}

export type VoiceType = 'Bass' | 'Bariton' | 'Tenor' | 'Alt' | 'Mezzosopran' | 'Sopran';

export interface VoiceProfile extends BaseRecord {
  range: VoiceRange;
  voiceType: { type: VoiceType; confidence: 'niedrig' | 'mittel'; note: string } | null;
  skills: Partial<Record<SkillKey, SkillScore>>;
  /** possible register break(s) as MIDI, if detected */
  registerBreaks: number[];
  goals: string[];
  /** self assessments 1..5 from the test questionnaire */
  selfAssessment: Record<string, number>;
  /** whether user has completed the initial test */
  testedAt: number | null;
  /** voice gender preference for voice type naming: affects naming only */
  voiceCategory: 'tief' | 'hoch' | 'unbekannt';
}

export interface VoiceTestResult extends BaseRecord {
  date: number;
  range: VoiceRange;
  skills: Partial<Record<SkillKey, SkillScore>>;
  details: Record<string, unknown>;
  level: string;
  strengths: string[];
  weaknesses: string[];
  /** steps that were skipped */
  skipped: string[];
  abortedForHealth?: boolean;
}

export interface ExerciseResult extends BaseRecord {
  exerciseId: string;
  date: number;
  level: number;
  /** 0..100 */
  score: number;
  /** skill contributions */
  skills: Partial<Record<SkillKey, number>>;
  feedback: string[];
  details?: Record<string, unknown>;
  durationSec: number;
}

export interface QueueItem extends BaseRecord {
  exerciseId: string;
  addedAt: number;
  reason: string;
  /** 'later' = user postponed; 'plan' = part of a composed session */
  source: 'later' | 'plan' | 'recommendation';
}

export interface PitchSummary {
  voicedRatio: number;
  lowest: number | null;
  highest: number | null;
  medianMidi: number | null;
  /** mean absolute cents deviation from nearest semitone during stable notes */
  meanCentsToNearest: number | null;
  stabilityCents: number | null;
}

export interface Recording extends BaseRecord {
  name: string;
  date: number;
  exerciseId?: string;
  songId?: string;
  mimeType: string;
  durationSec: number;
  /** pitch track sampled every 50 ms (MIDI or null), for later visual comparison */
  pitchTrack: (number | null)[];
  summary: PitchSummary;
  /** score of the exercise the recording belongs to, if any */
  score?: number;
}

/** Recording audio stored separately so lists load fast. */
export interface RecordingBlob {
  id: string; // same id as Recording
  blob: Blob;
}

export interface SongSection {
  id: string;
  name: string;
  start: number;
  end: number;
}

export interface UserSong extends BaseRecord {
  title: string;
  artist: string;
  genres: string[];
  /** user-entered or analysed vocal range (MIDI) */
  lowNote: number | null;
  highNote: number | null;
  key: string;
  notes: string;
  liked: boolean;
  hasAudio: boolean;
  audioName?: string;
  sections: SongSection[];
  /** optional reference melody the user entered ("C4:1 D4:1 E4:2") */
  melody?: string;
  /** semitone transposition the user prefers */
  transpose: number;
  createdAt: number;
}

export interface SongAudio {
  id: string; // = UserSong.id
  blob: Blob;
}

export interface SongFeedback extends BaseRecord {
  /** catalog song id */
  songId: string;
  rating: -1 | 0 | 1; // dislike / neutral / like
  status: 'neu' | 'probiert' | 'gemerkt';
}

export interface TasteProfile extends BaseRecord {
  artists: string[];
  genres: string[];
}

export interface TrainingSession extends BaseRecord {
  date: number;
  durationSec: number;
  exerciseIds: string[];
  /** subjective voice feeling after the session (health log) */
  voiceFeeling?: 'gut' | 'müde' | 'heiser' | 'schmerz';
}

export interface Settings {
  id: 'settings';
  updatedAt: number;
  referenceA4: number;
  germanNoteNames: boolean;
  instrument: 'piano' | 'soft' | 'synth';
  volume: number;
  /** cents tolerance considered "on pitch" */
  toleranceCents: number;
  /** mic gate */
  micSensitivity: 'niedrig' | 'mittel' | 'hoch';
  keepScreenOn: boolean;
  dailyMinutes: number;
  onboardingDone: boolean;
  lastBackupAt: number | null;
  /** user chose low or high voice category for naming voice types */
  voiceCategory: 'tief' | 'hoch' | 'unbekannt';
  name: string;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  updatedAt: 0,
  referenceA4: 440,
  germanNoteNames: true,
  instrument: 'piano',
  volume: 0.8,
  toleranceCents: 30,
  micSensitivity: 'mittel',
  keepScreenOn: true,
  dailyMinutes: 15,
  onboardingDone: false,
  lastBackupAt: null,
  voiceCategory: 'unbekannt',
  name: '',
};
