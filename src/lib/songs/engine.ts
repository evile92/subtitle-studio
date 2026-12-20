import { z } from 'zod';
import type { AIProviderAdapter } from '@/lib/ai/types';
import type { ArabicDialect } from '@/types/subtitle';
import type {
  SongContextProfile,
  SongLine,
  SongPreferencesConfig,
} from '@/types/song';
import {
  normalizeArabicDigitsToWestern,
  stripBidiControlChars,
} from '@/lib/translation/arabic-engine';
import {
  buildSingleSongLineRegeneratePrompts,
  buildSongAnalysisPrompts,
  buildSongProofreadPrompts,
  buildSongTranslationPrompts,
} from './prompts';

export const MAX_LYRIC_LINES_PER_BATCH = 60;

function coerceInt(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
  if (typeof val === 'string') {
    const match = val.match(/\d+/);
    if (match) return parseInt(match[0], 10);
  }
  return NaN;
}

function coerceIntArray(val: unknown): number[] {
  if (typeof val === 'number' && Number.isFinite(val)) return [Math.round(val)];
  if (typeof val === 'string') {
    const matches = val.match(/\d+/g);
    return matches ? matches.map((m) => parseInt(m, 10)).filter(Number.isFinite) : [];
  }
  if (Array.isArray(val)) {
    const out: number[] = [];
    for (const item of val) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        out.push(Math.round(item));
      } else if (typeof item === 'string') {
        const matches = item.match(/\d+/g);
        if (matches) {
          for (const m of matches) {
            const parsed = parseInt(m, 10);
            if (Number.isFinite(parsed)) out.push(parsed);
          }
        }
      }
    }
    return out;
  }
  return [];
}

function normalizeTextValue(text: string, targetLanguage: string): string {
  let out = stripBidiControlChars(text).trim();
  if (targetLanguage.toLowerCase() === 'ar') {
    out = normalizeArabicDigitsToWestern(out);
  }
  return out;
}

const MetaphorItemSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  return {
    originalExpression: String(
      obj.originalExpression ?? obj.expression ?? obj.phrase ?? obj.original ?? ''
    ).trim(),
    lineIndices: coerceIntArray(
      obj.lineIndices ?? obj.lines ?? obj.lineNumbers ?? obj.indices ?? []
    ),
    type: String(obj.type ?? obj.category ?? 'metaphor').toLowerCase(),
    intendedMeaning: String(
      obj.intendedMeaning ?? obj.meaning ?? obj.explanation ?? ''
    ).trim(),
    translationApproach: String(
      obj.translationApproach ?? obj.approach ?? obj.strategy ?? obj.recommendedStrategy ?? ''
    ).trim(),
  };
}, z.object({
  originalExpression: z.string(),
  lineIndices: z.array(z.number()).default([]),
  type: z
    .enum([
      'metaphor',
      'idiom',
      'slang',
      'wordplay',
      'cultural_reference',
      'symbolism',
    ])
    .catch('metaphor'),
  intendedMeaning: z.string().default(''),
  translationApproach: z.string().default(''),
}));

const RefrainItemSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  return {
    originalLine: String(
      obj.originalLine ?? obj.line ?? obj.original ?? obj.phrase ?? ''
    ).trim(),
    lineIndices: coerceIntArray(
      obj.lineIndices ?? obj.lines ?? obj.lineNumbers ?? []
    ),
    recommendedTranslation: String(
      obj.recommendedTranslation ?? obj.translation ?? obj.target ?? obj.arabic ?? ''
    ).trim(),
  };
}, z.object({
  originalLine: z.string(),
  lineIndices: z.array(z.number()).default([]),
  recommendedTranslation: z.string().default(''),
}));

const SongContextProfileSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  return {
    detectedGenre: String(obj.detectedGenre ?? obj.genre ?? 'Song').trim(),
    themeAndStory: String(
      obj.themeAndStory ?? obj.theme ?? obj.story ?? obj.summary ?? ''
    ).trim(),
    emotionalTone: String(obj.emotionalTone ?? obj.tone ?? obj.mood ?? '').trim(),
    speakerAndAddressee: String(
      obj.speakerAndAddressee ?? obj.speaker ?? obj.narrator ?? ''
    ).trim(),
    metaphorsAndSlang: Array.isArray(obj.metaphorsAndSlang)
      ? obj.metaphorsAndSlang
      : Array.isArray(obj.metaphors)
        ? obj.metaphors
        : Array.isArray(obj.idioms)
          ? obj.idioms
          : [],
    refrains: Array.isArray(obj.refrains)
      ? obj.refrains
      : Array.isArray(obj.choruses)
        ? obj.choruses
        : [],
    arabicPoeticGuidance:
      typeof obj.arabicPoeticGuidance === 'string' && obj.arabicPoeticGuidance.trim()
        ? obj.arabicPoeticGuidance.trim()
        : undefined,
  };
}, z.object({
  detectedGenre: z.string().default('Song'),
  themeAndStory: z.string().default(''),
  emotionalTone: z.string().default(''),
  speakerAndAddressee: z.string().default(''),
  metaphorsAndSlang: z.array(MetaphorItemSchema).default([]),
  refrains: z.array(RefrainItemSchema).default([]),
  arabicPoeticGuidance: z.string().optional(),
}));

const SongTranslationItemSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  return {
    index: coerceInt(obj.index ?? obj.lineIndex ?? obj.id ?? obj.sequence),
    translatedText: String(
      obj.translatedText ?? obj.translation ?? obj.text ?? obj.arabic ?? ''
    ),
    explanation:
      typeof obj.explanation === 'string'
        ? obj.explanation.trim()
        : typeof obj.note === 'string'
          ? obj.note.trim()
          : '',
  };
}, z.object({
  index: z.number(),
  translatedText: z.string(),
  explanation: z.string().optional().default(''),
}));

const SongTranslationResponseSchema = z.preprocess((raw) => {
  if (Array.isArray(raw)) {
    return { translations: raw };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const list = Array.isArray(obj.translations)
      ? obj.translations
      : Array.isArray(obj.lines)
        ? obj.lines
        : Array.isArray(obj.entries)
          ? obj.entries
          : [];
    return { translations: list };
  }
  return raw;
}, z.object({
  translations: z.array(SongTranslationItemSchema),
}));

const SongProofreadFixSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  return {
    index: coerceInt(obj.index ?? obj.lineIndex ?? obj.id ?? obj.sequence),
    translatedText: String(
      obj.translatedText ?? obj.translation ?? obj.improvedText ?? obj.text ?? ''
    ),
    reason: typeof obj.reason === 'string' ? obj.reason.trim() : undefined,
  };
}, z.object({
  index: z.number(),
  translatedText: z.string(),
  reason: z.string().optional(),
}));

const SongProofreadResponseSchema = z.preprocess((raw) => {
  if (Array.isArray(raw)) {
    return { fixes: raw };
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const list = Array.isArray(obj.fixes)
      ? obj.fixes
      : Array.isArray(obj.corrections)
        ? obj.corrections
        : Array.isArray(obj.changes)
          ? obj.changes
          : [];
    return { fixes: list };
  }
  return raw;
}, z.object({
  fixes: z.array(SongProofreadFixSchema),
}));

const SongRegenerateResponseSchema = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  return {
    translatedText: String(
      obj.translatedText ?? obj.translation ?? obj.text ?? ''
    ),
    alternatives: Array.isArray(obj.alternatives)
      ? obj.alternatives.map((a) => String(a ?? '').trim()).filter(Boolean)
      : [],
    explanation:
      typeof obj.explanation === 'string'
        ? obj.explanation.trim()
        : typeof obj.reasoning === 'string'
          ? obj.reasoning.trim()
          : '',
  };
}, z.object({
  translatedText: z.string(),
  alternatives: z.array(z.string()).default([]),
  explanation: z.string().optional().default(''),
}));

function normalizeRefrainKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[♪♫.,!?;:"'()[\]…]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministically unifies repeated identical source lyric lines (chorus/refrain)
 * using the canonical first translation when the user has not manually edited a line.
 */
function enforceRefrainUnity(lines: SongLine[]): SongLine[] {
  const canonicalByKey = new Map<string, string>();
  const countByKey = new Map<string, number>();

  for (const line of lines) {
    if (line.kind !== 'lyric') continue;
    const key = normalizeRefrainKey(line.originalText);
    if (!key) continue;
    countByKey.set(key, (countByKey.get(key) || 0) + 1);
  }

  for (const line of lines) {
    if (line.kind !== 'lyric') continue;
    const key = normalizeRefrainKey(line.originalText);
    if (!key || (countByKey.get(key) || 0) < 2) continue;
    const candidate = (line.translatedText || '').trim();
    if (!candidate) continue;
    if (line.isEditedByUser || !canonicalByKey.has(key)) {
      canonicalByKey.set(key, candidate);
    }
  }

  return lines.map((line) => {
    if (line.kind !== 'lyric' || line.isEditedByUser) return line;
    const key = normalizeRefrainKey(line.originalText);
    const canonical = canonicalByKey.get(key);
    if (!canonical || (countByKey.get(key) || 0) < 2) return line;
    if ((line.translatedText || '').trim() === canonical) return line;
    return {
      ...line,
      translatedText: canonical,
      aiTranslatedText: canonical,
    };
  });
}

/**
 * Stage 1: Full-song poetic & cultural analysis before translation.
 */
export async function analyzeSongStateless(params: {
  lines: SongLine[];
  title?: string;
  artist?: string;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
  aiAdapter: AIProviderAdapter;
}): Promise<{
  contextProfile: SongContextProfile;
  provider: string;
  model: string;
}> {
  const {
    lines,
    title,
    artist,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
    aiAdapter,
  } = params;

  const { systemPrompt, userPrompt } = buildSongAnalysisPrompts({
    lines,
    title,
    artist,
    sourceLanguage,
    targetLanguage,
    arabicDialect,
    preferences,
  });

  const result = await aiAdapter.generateStructured(
    {
      systemPrompt,
      userPrompt,
      temperature: 0.2,
      jsonMode: true,
    },
    SongContextProfileSchema,
    2
  );

  const profile: SongContextProfile = {
    songTitle: title?.trim() || undefined,
    artist: artist?.trim() || undefined,
    detectedGenre: result.data.detectedGenre,
    themeAndStory: result.data.themeAndStory,
    emotionalTone: result.data.emotionalTone,
    speakerAndAddressee: result.data.speakerAndAddressee,
    metaphorsAndSlang: result.data.metaphorsAndSlang.filter(
      (m) => m.originalExpression.length > 0
    ),
    refrains: result.data.refrains.filter((r) => r.originalLine.length > 0),
    arabicPoeticGuidance: result.data.arabicPoeticGuidance,
    generatedAt: new Date().toISOString(),
  };

  return {
    contextProfile: profile,
    provider: result.provider,
    model: result.model,
  };
}

/**
 * Stage 2: Translates all lyric lines (chunking into batches of MAX_LYRIC_LINES_PER_BATCH
 * while passing full song context and established refrain translations across batches).
 */
export async function translateSongLinesStateless(params: {
  lines: SongLine[];
  contextProfile?: SongContextProfile;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
  aiAdapter: AIProviderAdapter;
}): Promise<{
  lines: SongLine[];
  provider: string;
  model: string;
}> {
  const {
    lines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
    aiAdapter,
  } = params;

  const lyricLines = lines.filter((l) => l.kind === 'lyric');
  const translatedByIndex = new Map<
    number,
    { translatedText: string; explanation?: string }
  >();
  const establishedRefrainsMap = new Map<string, { originalLine: string; translatedText: string }>();

  let lastProvider = aiAdapter.provider as string;
  let lastModel = aiAdapter.model;

  for (let start = 0; start < lyricLines.length; start += MAX_LYRIC_LINES_PER_BATCH) {
    const batch = lyricLines.slice(start, start + MAX_LYRIC_LINES_PER_BATCH);

    const { systemPrompt, userPrompt } = buildSongTranslationPrompts({
      targetLines: batch,
      fullLines: lines,
      contextProfile,
      sourceLanguage,
      targetLanguage,
      arabicDialect,
      preferences,
      establishedRefrains: Array.from(establishedRefrainsMap.values()),
    });

    const result = await aiAdapter.generateStructured(
      {
        systemPrompt,
        userPrompt,
        temperature: preferences.style === 'lyrical_rhythmic' ? 0.35 : 0.25,
        jsonMode: true,
      },
      SongTranslationResponseSchema,
      2
    );

    lastProvider = result.provider;
    lastModel = result.model;

    const batchByIndex = new Map(batch.map((l) => [l.index, l]));
    for (const item of result.data.translations) {
      if (!Number.isFinite(item.index) || !batchByIndex.has(item.index)) continue;
      const cleanTranslated = normalizeTextValue(item.translatedText, targetLanguage);
      if (!cleanTranslated) continue;

      const cleanExplanation =
        preferences.includeExplanations && item.explanation
          ? normalizeTextValue(item.explanation, targetLanguage)
          : undefined;

      translatedByIndex.set(item.index, {
        translatedText: cleanTranslated,
        explanation: cleanExplanation || undefined,
      });

      const originalLine = batchByIndex.get(item.index)!.originalText;
      const refrainKey = normalizeRefrainKey(originalLine);
      if (preferences.unifyRefrains && refrainKey && !establishedRefrainsMap.has(refrainKey)) {
        establishedRefrainsMap.set(refrainKey, {
          originalLine,
          translatedText: cleanTranslated,
        });
      }
    }
  }

  let updatedLines: SongLine[] = lines.map((line) => {
    if (line.kind !== 'lyric') return line;
    const hit = translatedByIndex.get(line.index);
    if (!hit) return line;
    return {
      ...line,
      translatedText: hit.translatedText,
      aiTranslatedText: hit.translatedText,
      explanation: preferences.includeExplanations ? hit.explanation : undefined,
      isEditedByUser: false,
      status: 'translated',
    };
  });

  if (preferences.unifyRefrains) {
    updatedLines = enforceRefrainUnity(updatedLines);
  }

  return {
    lines: updatedLines,
    provider: lastProvider,
    model: lastModel,
  };
}

/**
 * Stage 3: Targeted QA pass verifying metaphor fidelity, gender agreement, and refrain unity.
 */
export async function proofreadSongStateless(params: {
  lines: SongLine[];
  contextProfile?: SongContextProfile;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
  aiAdapter: AIProviderAdapter;
}): Promise<{
  lines: SongLine[];
  fixesApplied: number;
  provider: string;
  model: string;
}> {
  const {
    lines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
    aiAdapter,
  } = params;

  const { systemPrompt, userPrompt } = buildSongProofreadPrompts({
    lines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect,
    preferences,
  });

  const result = await aiAdapter.generateStructured(
    {
      systemPrompt,
      userPrompt,
      temperature: 0.15,
      jsonMode: true,
    },
    SongProofreadResponseSchema,
    2
  );

  const fixByIndex = new Map<number, string>();
  for (const fix of result.data.fixes) {
    if (!Number.isFinite(fix.index)) continue;
    const cleaned = normalizeTextValue(fix.translatedText, targetLanguage);
    if (cleaned) {
      fixByIndex.set(fix.index, cleaned);
    }
  }

  let fixesApplied = 0;
  let updatedLines: SongLine[] = lines.map((line) => {
    if (line.kind !== 'lyric' || line.isEditedByUser) return line;
    const improved = fixByIndex.get(line.index);
    if (!improved || improved === (line.translatedText || '').trim()) return line;
    fixesApplied += 1;
    return {
      ...line,
      translatedText: improved,
      aiTranslatedText: improved,
      status: 'translated',
    };
  });

  if (preferences.unifyRefrains) {
    const before = updatedLines;
    updatedLines = enforceRefrainUnity(updatedLines);
    for (let i = 0; i < before.length; i++) {
      if (before[i].translatedText !== updatedLines[i].translatedText) {
        fixesApplied += 1;
      }
    }
  }

  return {
    lines: updatedLines,
    fixesApplied,
    provider: result.provider,
    model: result.model,
  };
}

/**
 * Regenerates a single lyric line with 3 stylistic alternatives.
 */
export async function regenerateSongLineStateless(params: {
  targetLine: SongLine;
  surroundingLines: SongLine[];
  contextProfile?: SongContextProfile;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
  customDirective?: string;
  aiAdapter: AIProviderAdapter;
}): Promise<{
  translatedText: string;
  alternatives: string[];
  explanation?: string;
  provider: string;
  model: string;
}> {
  const {
    targetLine,
    surroundingLines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
    customDirective,
    aiAdapter,
  } = params;

  const { systemPrompt, userPrompt } = buildSingleSongLineRegeneratePrompts({
    targetLine,
    surroundingLines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect,
    preferences,
    customDirective,
  });

  const result = await aiAdapter.generateStructured(
    {
      systemPrompt,
      userPrompt,
      temperature: 0.45,
      jsonMode: true,
    },
    SongRegenerateResponseSchema,
    2
  );

  const primary = normalizeTextValue(result.data.translatedText, targetLanguage);
  const alternatives = result.data.alternatives
    .map((alt) => normalizeTextValue(alt, targetLanguage))
    .filter((alt) => alt.length > 0 && alt !== primary)
    .slice(0, 3);
  const explanation = result.data.explanation
    ? normalizeTextValue(result.data.explanation, targetLanguage)
    : undefined;

  return {
    translatedText: primary,
    alternatives,
    explanation: explanation || undefined,
    provider: result.provider,
    model: result.model,
  };
}
