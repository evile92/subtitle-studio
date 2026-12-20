import type { ArabicDialect } from './subtitle';

export type SongInputFormat = 'plain' | 'lrc' | 'srt' | 'youtube';

export type SongTranslationStyle =
  | 'poetic_balanced'
  | 'faithful_meaning'
  | 'lyrical_rhythmic';

export interface SongPreferencesConfig {
  style: SongTranslationStyle;
  /** OFF by default — user explicitly toggles on when needed. */
  includeExplanations: boolean;
  /** Matches movie default (true); when false, softens strong language tastefully. */
  preserveProfanity: boolean;
  /** Keeps repeated chorus/refrain lines identically translated across the song. */
  unifyRefrains: boolean;
  customInstructions?: string;
}

export interface SongLine {
  /** 1-based index of every line in the song (lyric, section, and blank). */
  index: number;
  kind: 'lyric' | 'section' | 'blank';
  /** Active section label (e.g. "Chorus", "Verse 1"), carried on lyric lines inside that section. */
  sectionName?: string;
  originalText: string;
  startMs?: number;
  endMs?: number;
  /** Original LRC timestamp tag e.g. "[00:12.34]". */
  lrcTag?: string;
  /** Original SRT timestamp strings e.g. "00:00:12,340". */
  srtStart?: string;
  srtEnd?: string;
  translatedText?: string;
  aiTranslatedText?: string;
  /** Optional concise metaphor/cultural note generated only when includeExplanations is true. */
  explanation?: string;
  isEditedByUser?: boolean;
  status?: 'pending' | 'translated' | 'edited';
}

export interface SongMetaphorItem {
  originalExpression: string;
  lineIndices: number[];
  type:
    | 'metaphor'
    | 'idiom'
    | 'slang'
    | 'wordplay'
    | 'cultural_reference'
    | 'symbolism';
  intendedMeaning: string;
  translationApproach: string;
}

export interface SongRefrainItem {
  originalLine: string;
  lineIndices: number[];
  recommendedTranslation: string;
}

export interface SongContextProfile {
  songTitle?: string;
  artist?: string;
  detectedGenre: string;
  themeAndStory: string;
  emotionalTone: string;
  /** Explicitly tracks singer and addressee gender for accurate Arabic grammar. */
  speakerAndAddressee: string;
  metaphorsAndSlang: SongMetaphorItem[];
  refrains: SongRefrainItem[];
  arabicPoeticGuidance?: string;
  generatedAt: string;
}

export interface SongJob {
  id: string;
  title: string;
  artist?: string;
  fileName?: string;
  inputFormat: SongInputFormat;
  sourceLanguage: string;
  detectedSourceLanguage?: string;
  targetLanguage: string;
  arabicDialect: ArabicDialect;
  preferences: SongPreferencesConfig;
  lines: SongLine[];
  lyricLineCount: number;
  contextProfile?: SongContextProfile;
  status:
    | 'idle'
    | 'analyzing'
    | 'translating'
    | 'proofreading'
    | 'completed'
    | 'failed';
  error?: string;
  providerUsed?: string;
  modelUsed?: string;
  createdAt: string;
  updatedAt: string;
}
