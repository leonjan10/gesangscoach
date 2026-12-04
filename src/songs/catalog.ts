/**
 * Built-in starter catalog for the song finder.
 *
 * IMPORTANT – honesty notes shown in the UI:
 * - Vocal ranges are ROUGH ESTIMATES of the main vocal line in the original key
 *   (not verified against sheet music). Users can correct them; corrected values win.
 * - There is NO popularity / chart data in here. The app does not invent trends.
 * - Only metadata. No audio, no lyrics.
 */

export type Demand = 'falsett' | 'halten' | 'beweglichkeit' | 'rhythmus' | 'umfang' | 'dynamik' | 'hohe-lage' | 'tiefe-lage' | 'ausdruck';

export const DEMAND_LABELS: Record<Demand, string> = {
  falsett: 'Kopfstimme/Falsett',
  halten: 'lange Töne',
  beweglichkeit: 'Verzierungen/Läufe',
  rhythmus: 'Rhythmus/Flow',
  umfang: 'großer Umfang',
  dynamik: 'leise ↔ laut',
  'hohe-lage': 'hohe Lage',
  'tiefe-lage': 'tiefe Lage',
  ausdruck: 'emotionaler Ausdruck',
};

export interface CatalogSong {
  id: string;
  title: string;
  artist: string;
  tags: string[];
  /** estimated lowest / highest note of the main vocal (MIDI) */
  low: number;
  high: number;
  demands: Demand[];
  /** 1 (easy) .. 5 (very hard) – rough estimate */
  difficulty: number;
  year: number;
}

export interface ArtistInfo {
  name: string;
  tags: string[];
  similar: string[];
}

// MIDI helpers for readability: C3=48, C4=60, C5=72
const n = (name: string) => {
  const m = /^([A-H])(#?)(\d)$/.exec(name)!;
  const pc: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, H: 11 };
  return (Number(m[3]) + 1) * 12 + pc[m[1]] + (m[2] ? 1 : 0);
};

type Row = [string, string, string[], string, string, Demand[], number, number];
const ROWS: Row[] = [
  // --- emotional pop (male) ---
  ['Perfect', 'Ed Sheeran', ['pop', 'ballade', 'akustik', 'emotional'], 'D#3', 'G#4', ['falsett', 'halten', 'ausdruck'], 3, 2017],
  ['Photograph', 'Ed Sheeran', ['pop', 'ballade', 'akustik', 'emotional'], 'D3', 'E4', ['ausdruck'], 2, 2014],
  ['Thinking Out Loud', 'Ed Sheeran', ['pop', 'soul', 'ballade', 'emotional'], 'C#3', 'G#4', ['falsett', 'ausdruck'], 3, 2014],
  ['Shape of You', 'Ed Sheeran', ['pop', 'dance', 'rhythmisch'], 'C#3', 'E4', ['rhythmus'], 2, 2017],
  ['Happier', 'Ed Sheeran', ['pop', 'ballade', 'emotional'], 'C3', 'G4', ['falsett', 'ausdruck'], 3, 2017],
  ['Supermarket Flowers', 'Ed Sheeran', ['pop', 'ballade', 'klavier', 'emotional'], 'C3', 'G4', ['ausdruck', 'dynamik'], 3, 2017],
  ['Dancing On My Own', 'Calum Scott', ['pop', 'ballade', 'klavier', 'emotional'], 'C#3', 'A4', ['falsett', 'hohe-lage', 'ausdruck'], 4, 2016],
  ['You Are The Reason', 'Calum Scott', ['pop', 'ballade', 'klavier', 'emotional'], 'A2', 'A4', ['umfang', 'falsett', 'dynamik', 'ausdruck'], 4, 2018],
  ['Biblical', 'Calum Scott', ['pop', 'ballade', 'emotional'], 'B2', 'G#4', ['ausdruck', 'falsett'], 3, 2021],
  ['Someone You Loved', 'Lewis Capaldi', ['pop', 'ballade', 'klavier', 'emotional'], 'C#3', 'A4', ['hohe-lage', 'dynamik', 'ausdruck'], 4, 2019],
  ['Before You Go', 'Lewis Capaldi', ['pop', 'ballade', 'emotional'], 'D#3', 'A#4', ['hohe-lage', 'ausdruck'], 4, 2019],
  ['Say You Won\'t Let Go', 'James Arthur', ['pop', 'akustik', 'emotional'], 'A2', 'G4', ['ausdruck'], 3, 2016],
  ['Impossible', 'James Arthur', ['pop', 'ballade', 'soul', 'emotional'], 'C3', 'A4', ['hohe-lage', 'dynamik', 'ausdruck'], 4, 2012],
  ['Let Her Go', 'Passenger', ['folk', 'akustik', 'emotional'], 'C3', 'F4', ['ausdruck'], 2, 2012],
  ['Another Love', 'Tom Odell', ['pop', 'indie', 'klavier', 'emotional'], 'B2', 'A4', ['dynamik', 'hohe-lage', 'ausdruck'], 4, 2013],
  ['Let It Go', 'James Bay', ['folk', 'akustik', 'emotional'], 'B2', 'A4', ['falsett', 'ausdruck'], 3, 2014],
  ['Waves', 'Dean Lewis', ['pop', 'indie', 'emotional'], 'D3', 'G4', ['ausdruck'], 3, 2016],
  ['Be Alright', 'Dean Lewis', ['pop', 'akustik', 'emotional'], 'C3', 'G4', ['ausdruck'], 3, 2018],
  ['Take Me To Church', 'Hozier', ['indie', 'soul', 'emotional'], 'A2', 'A4', ['umfang', 'dynamik', 'ausdruck'], 4, 2013],
  ['Stay With Me', 'Sam Smith', ['pop', 'soul', 'emotional'], 'C3', 'A#4', ['hohe-lage', 'falsett'], 4, 2014],
  ['Treat You Better', 'Shawn Mendes', ['pop', 'rhythmisch'], 'D3', 'A4', ['hohe-lage', 'rhythmus'], 3, 2016],
  ['Stitches', 'Shawn Mendes', ['pop'], 'C#3', 'G4', ['rhythmus'], 3, 2015],
  ['Let Me Down Slowly', 'Alec Benjamin', ['pop', 'indie', 'emotional'], 'C#3', 'A4', ['falsett', 'ausdruck'], 3, 2018],
  ['Human', 'Rag\'n\'Bone Man', ['soul', 'blues', 'pop'], 'G2', 'E4', ['tiefe-lage', 'ausdruck'], 3, 2016],
  ['Leave A Light On', 'Tom Walker', ['pop', 'soul', 'emotional'], 'C3', 'A4', ['hohe-lage', 'ausdruck'], 4, 2018],
  ['Yellow', 'Coldplay', ['rock', 'indie', 'pop'], 'B2', 'G#4', ['falsett'], 2, 2000],
  ['Fix You', 'Coldplay', ['rock', 'pop', 'ballade', 'emotional'], 'G2', 'A4', ['falsett', 'umfang', 'dynamik'], 3, 2005],
  ['Hallelujah', 'Jeff Buckley', ['ballade', 'folk', 'emotional'], 'C3', 'G4', ['halten', 'dynamik', 'ausdruck'], 3, 1994],
  ['Hey There Delilah', 'Plain White T\'s', ['akustik', 'pop'], 'D3', 'F#4', ['ausdruck'], 2, 2006],
  ['Riptide', 'Vance Joy', ['indie', 'folk', 'akustik'], 'C#3', 'F#4', ['rhythmus'], 2, 2013],
  ['Counting Stars', 'OneRepublic', ['pop', 'rhythmisch'], 'C#3', 'A4', ['hohe-lage', 'rhythmus'], 4, 2013],
  ['Lose You To Love Me', 'Selena Gomez', ['pop', 'ballade', 'emotional'], 'E3', 'D5', ['ausdruck'], 3, 2019],
  ['Someone Like You', 'Adele', ['pop', 'ballade', 'klavier', 'emotional'], 'A3', 'E5', ['dynamik', 'ausdruck'], 4, 2011],
  ['When The Party\'s Over', 'Billie Eilish', ['pop', 'ballade', 'emotional'], 'G3', 'C5', ['dynamik', 'halten'], 3, 2018],
  ['Lovely', 'Billie Eilish & Khalid', ['pop', 'ballade', 'emotional'], 'G3', 'E5', ['halten', 'ausdruck'], 3, 2018],
  ['All Of Me', 'John Legend', ['pop', 'soul', 'klavier', 'emotional'], 'G#2', 'F4', ['ausdruck', 'dynamik'], 3, 2013],
  ['Stand By Me', 'Ben E. King', ['soul', 'klassiker'], 'G2', 'C4', ['rhythmus'], 1, 1961],
  ['Can\'t Help Falling in Love', 'Elvis Presley', ['ballade', 'klassiker'], 'G2', 'D4', ['halten'], 1, 1961],
  // --- German pop ---
  ['80 Millionen', 'Max Giesinger', ['deutschpop', 'pop', 'emotional'], 'C3', 'G4', ['ausdruck'], 3, 2016],
  ['Der Junge, der rennt', 'Wincent Weiss', ['deutschpop', 'pop'], 'C#3', 'F#4', ['rhythmus'], 2, 2017],
  ['Pocahontas', 'AnnenMayKantereit', ['deutschpop', 'indie'], 'G2', 'D4', ['tiefe-lage', 'ausdruck'], 2, 2015],
  ['Wenn sie tanzt', 'Max Giesinger', ['deutschpop', 'pop'], 'C3', 'G4', ['ausdruck'], 3, 2016],
  // --- Russian melodic / "deep" rap (sung hooks + flow) ---
  ['Kosandra (Косандра)', 'Miyagi & Andy Panda', ['russischer rap', 'deep rap', 'melodisch', 'rhythmisch'], 'A2', 'C#4', ['rhythmus', 'beweglichkeit'], 3, 2020],
  ['Minor (Минор)', 'Miyagi & Andy Panda', ['russischer rap', 'deep rap', 'melodisch'], 'A2', 'C4', ['rhythmus'], 2, 2019],
  ['Yamakasi', 'Miyagi & Andy Panda', ['russischer rap', 'deep rap', 'melodisch', 'rhythmisch'], 'G2', 'D4', ['rhythmus', 'beweglichkeit'], 3, 2020],
  ['Medina (Медина)', 'Jah Khalib', ['russischer rap', 'deep rap', 'r&b', 'melodisch'], 'A2', 'D4', ['beweglichkeit', 'ausdruck'], 3, 2016],
  ['Leila (Лейла)', 'Jah Khalib', ['russischer rap', 'r&b', 'melodisch'], 'A2', 'C#4', ['beweglichkeit'], 2, 2016],
  ['ASPHALT 8', 'Macan', ['russischer rap', 'deep rap', 'melodisch'], 'G2', 'C4', ['rhythmus', 'ausdruck'], 2, 2021],
  ['Devochka-voina (Девочка-война)', 'HammAli & Navai', ['russischer rap', 'r&b', 'melodisch', 'emotional'], 'A2', 'E4', ['beweglichkeit', 'ausdruck'], 3, 2018],
  ['Polozhenie (Положение)', 'Scriptonite', ['russischer rap', 'deep rap', 'rhythmisch'], 'F#2', 'B3', ['rhythmus', 'tiefe-lage'], 2, 2017],
  ['Ty i ya (Ты и я)', 'Xcho', ['russischer rap', 'melodisch', 'emotional'], 'A2', 'D4', ['ausdruck'], 2, 2021],
  ['Kometa (Комета)', 'JONY', ['russischer pop', 'melodisch', 'emotional'], 'B2', 'E4', ['ausdruck'], 2, 2019],
  ['Siyai (Сияй)', 'Ramil\'', ['russischer pop', 'melodisch'], 'A2', 'E4', ['ausdruck'], 3, 2019],
  ['Detstvo (Детство)', 'Rauf & Faik', ['russischer pop', 'melodisch', 'emotional'], 'B2', 'F#4', ['ausdruck', 'falsett'], 3, 2018],
];

export const CATALOG: CatalogSong[] = ROWS.map(([title, artist, tags, low, high, demands, difficulty, year]) => ({
  id: (artist + '-' + title).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  title,
  artist,
  tags,
  low: n(low),
  high: n(high),
  demands,
  difficulty,
  year,
}));

export const ARTISTS: ArtistInfo[] = [
  { name: 'Ed Sheeran', tags: ['pop', 'akustik', 'emotional'], similar: ['Calum Scott', 'James Arthur', 'Shawn Mendes', 'Passenger', 'James Bay', 'Dean Lewis'] },
  { name: 'Calum Scott', tags: ['pop', 'ballade', 'emotional'], similar: ['Lewis Capaldi', 'Sam Smith', 'Ed Sheeran', 'Tom Walker', 'Dean Lewis'] },
  { name: 'Lewis Capaldi', tags: ['pop', 'ballade', 'emotional'], similar: ['Calum Scott', 'Tom Walker', 'James Arthur', 'Dean Lewis', 'Tom Odell'] },
  { name: 'James Arthur', tags: ['pop', 'soul', 'emotional'], similar: ['Lewis Capaldi', 'Ed Sheeran', 'Rag\'n\'Bone Man', 'Tom Walker'] },
  { name: 'Passenger', tags: ['folk', 'akustik'], similar: ['Ed Sheeran', 'Vance Joy', 'James Bay'] },
  { name: 'Tom Odell', tags: ['indie', 'klavier', 'emotional'], similar: ['Hozier', 'Lewis Capaldi', 'Dean Lewis'] },
  { name: 'James Bay', tags: ['folk', 'akustik'], similar: ['Ed Sheeran', 'Passenger', 'Hozier'] },
  { name: 'Dean Lewis', tags: ['pop', 'indie', 'emotional'], similar: ['Lewis Capaldi', 'Calum Scott', 'Alec Benjamin'] },
  { name: 'Hozier', tags: ['indie', 'soul'], similar: ['Tom Odell', 'James Bay', 'Rag\'n\'Bone Man'] },
  { name: 'Sam Smith', tags: ['pop', 'soul'], similar: ['Calum Scott', 'Adele', 'John Legend'] },
  { name: 'Shawn Mendes', tags: ['pop'], similar: ['Ed Sheeran', 'OneRepublic', 'Alec Benjamin'] },
  { name: 'Alec Benjamin', tags: ['pop', 'indie'], similar: ['Dean Lewis', 'Shawn Mendes'] },
  { name: 'Rag\'n\'Bone Man', tags: ['soul', 'blues'], similar: ['James Arthur', 'Hozier', 'Tom Walker'] },
  { name: 'Tom Walker', tags: ['pop', 'soul'], similar: ['Lewis Capaldi', 'Rag\'n\'Bone Man', 'James Arthur'] },
  { name: 'Coldplay', tags: ['rock', 'pop'], similar: ['OneRepublic', 'Tom Odell'] },
  { name: 'OneRepublic', tags: ['pop'], similar: ['Coldplay', 'Shawn Mendes'] },
  { name: 'Adele', tags: ['pop', 'soul', 'ballade'], similar: ['Sam Smith', 'Lewis Capaldi'] },
  { name: 'Billie Eilish', tags: ['pop', 'ballade'], similar: ['Selena Gomez', 'Lewis Capaldi'] },
  { name: 'Max Giesinger', tags: ['deutschpop'], similar: ['Wincent Weiss', 'AnnenMayKantereit'] },
  { name: 'Wincent Weiss', tags: ['deutschpop'], similar: ['Max Giesinger'] },
  { name: 'AnnenMayKantereit', tags: ['deutschpop', 'indie'], similar: ['Max Giesinger'] },
  { name: 'Miyagi & Andy Panda', tags: ['russischer rap', 'deep rap', 'melodisch'], similar: ['Jah Khalib', 'Macan', 'HammAli & Navai', 'Scriptonite', 'Xcho'] },
  { name: 'Jah Khalib', tags: ['russischer rap', 'r&b', 'melodisch'], similar: ['Miyagi & Andy Panda', 'HammAli & Navai', 'JONY', 'Xcho'] },
  { name: 'Macan', tags: ['russischer rap', 'deep rap'], similar: ['Miyagi & Andy Panda', 'Xcho', 'Scriptonite'] },
  { name: 'HammAli & Navai', tags: ['russischer rap', 'r&b'], similar: ['Jah Khalib', 'JONY', 'Rauf & Faik'] },
  { name: 'Scriptonite', tags: ['russischer rap', 'deep rap'], similar: ['Miyagi & Andy Panda', 'Macan'] },
  { name: 'Xcho', tags: ['russischer rap', 'melodisch'], similar: ['Macan', 'Jah Khalib', 'Ramil\''] },
  { name: 'JONY', tags: ['russischer pop', 'melodisch'], similar: ['Rauf & Faik', 'Ramil\'', 'HammAli & Navai'] },
  { name: 'Ramil\'', tags: ['russischer pop', 'melodisch'], similar: ['JONY', 'Xcho'] },
  { name: 'Rauf & Faik', tags: ['russischer pop', 'melodisch'], similar: ['JONY', 'HammAli & Navai'] },
];

/** Genres offered in the taste picker. */
export const GENRES = ['emotional', 'pop', 'ballade', 'akustik', 'soul', 'indie', 'folk', 'rock', 'deutschpop', 'russischer rap', 'deep rap', 'russischer pop', 'r&b', 'melodisch', 'rhythmisch', 'klassiker', 'klavier'];

/** Starting taste from the project brief – user can change it any time. */
export const DEFAULT_TASTE = {
  artists: ['Ed Sheeran', 'Calum Scott', 'Miyagi & Andy Panda'],
  genres: ['emotional', 'pop', 'deep rap', 'russischer rap'],
};
