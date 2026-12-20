import type { ArabicDialect } from '@/types/subtitle';
import type {
  SongContextProfile,
  SongLine,
  SongPreferencesConfig,
  SongTranslationStyle,
} from '@/types/song';
import { getArabicDialectOption, getLanguageName } from '@/lib/languages';

const SONG_STYLE_DESCRIPTIONS: Record<SongTranslationStyle, string> = {
  poetic_balanced:
    'Balanced Poetic (Default): Capture the true intended meaning and emotional subtext with fluid, graceful, natural poetic phrasing—never stiff literal prose and never sacrificing meaning for ornament.',
  faithful_meaning:
    'Faithful & Clear Meaning: Deliver the exact intended message of every line in clean, natural, idiomatic language with minimal poetic embellishment so the listener understands every lyric effortlessly.',
  lyrical_rhythmic:
    'Lyrical & Rhythmic: Prioritize musicality, evocative poetic imagery, cadence, and singable flow while staying faithful to the core emotion and true meaning of the song.',
};

function formatFullLyricsForPrompt(lines: SongLine[]): string {
  return lines
    .map((line) => {
      if (line.kind === 'blank') return '';
      if (line.kind === 'section') return line.originalText;
      return `[${line.index}] ${line.originalText}`;
    })
    .join('\n');
}

function buildArabicPoeticSection(
  arabicDialect: ArabicDialect,
  contextProfile?: SongContextProfile
): string {
  const dialectOption = getArabicDialectOption(arabicDialect);
  const guidanceLine = contextProfile?.arabicPoeticGuidance
    ? `\nSong-Specific Arabic Guidance: ${contextProfile.arabicPoeticGuidance}`
    : '';

  return `
=== ARABIC POETIC LOCALIZATION RULES ===
Target Variety: ${dialectOption.nameEn} (${dialectOption.nativeLabel})
${dialectOption.promptGuidelines}
- Preserve strict masculine/feminine agreement (التذكير والتأنيث) and singular/dual/plural forms matching the singer and addressee established in the song analysis.
- Never produce stiff word-for-word English/foreign calques (e.g., avoid literal "السماء تعلم" for "Heaven knows", "قطعة من الكعكة" for "piece of cake", or "تم + المصدر").
- Never leave stray untranslated foreign words unless they are deliberate proper nouns, brand names, or untranslatable musical ad-libs.${guidanceLine}`;
}

export function buildSongAnalysisPrompts(params: {
  lines: SongLine[];
  title?: string;
  artist?: string;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
}): { systemPrompt: string; userPrompt: string } {
  const {
    lines,
    title,
    artist,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
  } = params;

  const sourceLangName = getLanguageName(sourceLanguage, 'en');
  const targetLangName = getLanguageName(targetLanguage, 'en');
  const isArabic = targetLanguage.toLowerCase() === 'ar';
  const dialectOption = getArabicDialectOption(arabicDialect);

  const metaLines: string[] = [];
  if (title?.trim()) metaLines.push(`Song Title: ${title.trim()}`);
  if (artist?.trim()) metaLines.push(`Artist: ${artist.trim()}`);

  const systemPrompt = `You are a Master Literary Song Translator, Lyricist, and Cultural Analyst specializing in translating music from ${sourceLangName} into ${targetLangName}${
    isArabic ? ` (${dialectOption.nameEn})` : ''
  }.

Your task is to read and deeply analyze the ENTIRE song BEFORE a single line is translated.
Songs are NOT movie dialogue or prose: they rely on metaphor, symbolism, double-entendres, street slang, cultural allusions, emotional subtext, enjambment (sentences split across consecutive lines), and recurring refrains/choruses.

ANTI-LITERALISM MANDATE:
- Decode the TRUE intended meaning of every metaphor, idiom, hip-hop/pop slang phrase, wordplay, and cultural reference—never give shallow literal dictionary glosses.
- Explicitly identify WHO is singing (gender/persona) and WHOM they are addressing (gender/relationship) so Arabic pronouns and verb conjugations remain accurate throughout.
- Identify repeated chorus/hook/refrain lines and establish ONE canonical, natural, poetic recommended translation in ${targetLangName} so every repetition matches cleanly.

Return strictly valid JSON matching this schema:
{
  "detectedGenre": "string (e.g. Melancholic Indie Ballad, Hip-Hop / Rap, Pop Anthem, R&B)",
  "themeAndStory": "string (concise summary of the true story, message, and emotional arc)",
  "emotionalTone": "string (e.g. bittersweet, defiant, yearning, ironic, triumphant)",
  "speakerAndAddressee": "string (explicit gender & relationship analysis, e.g. 'Male narrator addressing a former female lover')",
  "metaphorsAndSlang": [
    {
      "originalExpression": "string",
      "lineIndices": [number],
      "type": "metaphor | idiom | slang | wordplay | cultural_reference | symbolism",
      "intendedMeaning": "string (the real meaning behind the imagery)",
      "translationApproach": "string (how to render it naturally in the target language)"
    }
  ],
  "refrains": [
    {
      "originalLine": "string",
      "lineIndices": [number],
      "recommendedTranslation": "string (canonical translation in ${targetLangName})"
    }
  ],
  "arabicPoeticGuidance": "string (optional specific advice on Arabic diction, tone, cadence, and pronoun gender)"
}`;

  const userPrompt = `${
    metaLines.length > 0 ? metaLines.join('\n') + '\n\n' : ''
  }FULL SONG LYRICS (numbers in brackets are line indices):\n${formatFullLyricsForPrompt(
    lines
  )}\n\nAnalyze the song completely and return the JSON analysis object.`;

  return { systemPrompt, userPrompt };
}

export function buildSongTranslationPrompts(params: {
  targetLines: SongLine[];
  fullLines: SongLine[];
  contextProfile?: SongContextProfile;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
  establishedRefrains?: Array<{ originalLine: string; translatedText: string }>;
}): { systemPrompt: string; userPrompt: string } {
  const {
    targetLines,
    fullLines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
    establishedRefrains = [],
  } = params;

  const sourceLangName = getLanguageName(sourceLanguage, 'en');
  const targetLangName = getLanguageName(targetLanguage, 'en');
  const isArabic = targetLanguage.toLowerCase() === 'ar';

  const profanityRule = preferences.preserveProfanity
    ? '- Preserve strong language, raw street grit, and explicit phrasing faithfully to match the artist’s real emotional intensity.'
    : '- Soften explicit profanity and vulgarity tastefully into clean yet emotionally fitting expressions that preserve the line’s attitude.';

  const refrainRule = preferences.unifyRefrains
    ? '- REFRAIN UNITY (MANDATORY): Whenever a lyric line repeats verbatim (chorus/hook/refrain), translate it with the EXACT SAME wording every time it appears, following the established refrain table below.'
    : '- You may subtly vary repeated lines if the evolving context calls for a slightly different nuance.';

  const explanationRule = preferences.includeExplanations
    ? `- MEANING NOTES (ENABLED): For lines containing a notable metaphor, idiom, wordplay, slang phrase, or cultural reference, include a concise 1-sentence "explanation" written in ${targetLangName} explaining the hidden/intended meaning. For straightforward lines with no hidden nuance, omit "explanation" or set it to "".`
    : '- DO NOT generate any "explanation" field. Return only "index" and "translatedText" for each line.';

  const customRule = preferences.customInstructions?.trim()
    ? `\n- Custom Translator Directive: ${preferences.customInstructions.trim()}`
    : '';

  const arabicSection = isArabic
    ? '\n' + buildArabicPoeticSection(arabicDialect, contextProfile)
    : '';

  const contextSection = contextProfile
    ? `
=== SONG MEANING & CONTEXT PROFILE ===
${contextProfile.songTitle ? `Title: ${contextProfile.songTitle}\n` : ''}${
        contextProfile.artist ? `Artist: ${contextProfile.artist}\n` : ''
      }Genre: ${contextProfile.detectedGenre}
Theme & Story: ${contextProfile.themeAndStory}
Emotional Tone: ${contextProfile.emotionalTone}
Speaker & Addressee: ${contextProfile.speakerAndAddressee}
${
  contextProfile.metaphorsAndSlang.length > 0
    ? `Decoded Metaphors & Slang:\n${contextProfile.metaphorsAndSlang
        .map(
          (m) =>
            `  * "${m.originalExpression}" [${m.type}, lines ${m.lineIndices.join(
              ', '
            )}]: Real meaning = "${m.intendedMeaning}". Approach: ${m.translationApproach}`
        )
        .join('\n')}`
    : ''
}
`
    : '';

  const refrainItems = new Map<string, string>();
  if (preferences.unifyRefrains) {
    for (const r of contextProfile?.refrains || []) {
      if (r.originalLine.trim() && r.recommendedTranslation.trim()) {
        refrainItems.set(r.originalLine.trim(), r.recommendedTranslation.trim());
      }
    }
    for (const r of establishedRefrains) {
      if (r.originalLine.trim() && r.translatedText.trim()) {
        refrainItems.set(r.originalLine.trim(), r.translatedText.trim());
      }
    }
  }

  const refrainSection =
    refrainItems.size > 0
      ? `
=== ESTABLISHED REFRAINS / CHORUSES (USE EXACT MATCH) ===
${Array.from(refrainItems.entries())
  .map(([orig, trans]) => `- "${orig}" => "${trans}"`)
  .join('\n')}
`
      : '';

  const systemPrompt = `You are a Master Literary Song Translator translating lyrics from ${sourceLangName} into ${targetLangName}.
Style Mode: ${SONG_STYLE_DESCRIPTIONS[preferences.style]}

CORE SONG TRANSLATION RULES:
1. Translate EVERY single lyric line requested in "TARGET LINES TO TRANSLATE", preserving its exact numeric "index".
2. Never skip, merge, or reorder lyric lines. Return exactly one translation object per requested line index.
3. CROSS-LINE ENJAMBMENT: Read the full surrounding song context FIRST to grasp complete poetic thoughts split across two or more consecutive lines, then distribute natural ${targetLangName} phrasing cleanly back 1-to-1 per line index.
4. Translate idioms, metaphors, slang, and wordplay by their TRUE intended meaning—never word-for-word literal calques.
5. ${refrainRule.replace(/^- /, '')}
6. ${profanityRule.replace(/^- /, '')}
7. ${explanationRule.replace(/^- /, '')}
8. Never put line numbers, brackets, timestamps, or meta-notes inside "translatedText".${customRule}
${arabicSection}

Return strictly valid JSON:
{
  "translations": [
    ${
      preferences.includeExplanations
        ? `{ "index": 1, "translatedText": "...", "explanation": "optional 1-sentence note or empty string" }`
        : `{ "index": 1, "translatedText": "..." }`
    }
  ]
}`;

  const fullSongPreview = formatFullLyricsForPrompt(fullLines);
  const targetPayload = targetLines.map((l) => ({
    index: l.index,
    section: l.sectionName || undefined,
    originalText: l.originalText,
  }));

  const userPrompt = `${contextSection}${refrainSection}
=== FULL SONG REFERENCE (FOR FLOW & ENJAMBMENT) ===
${fullSongPreview}

=== TARGET LINES TO TRANSLATE (${targetLines.length} lines) ===
${JSON.stringify(targetPayload, null, 2)}

Translate every target line index 1-to-1 into natural, meaningful ${targetLangName} and return the JSON object.`;

  return { systemPrompt, userPrompt };
}

export function buildSongProofreadPrompts(params: {
  lines: SongLine[];
  contextProfile?: SongContextProfile;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
}): { systemPrompt: string; userPrompt: string } {
  const {
    lines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
  } = params;

  const sourceLangName = getLanguageName(sourceLanguage, 'en');
  const targetLangName = getLanguageName(targetLanguage, 'en');
  const isArabic = targetLanguage.toLowerCase() === 'ar';

  const lyricLines = lines.filter((l) => l.kind === 'lyric');
  const arabicNote = isArabic
    ? '\n' + buildArabicPoeticSection(arabicDialect, contextProfile)
    : '';

  const systemPrompt = `You are a Senior Song Translation Editor reviewing a ${sourceLangName} -> ${targetLangName} lyric translation.
Style Mode: ${SONG_STYLE_DESCRIPTIONS[preferences.style]}

Check ONLY for real quality defects:
1. Awkward literalisms, dictionary calques, or missed metaphor/slang meaning.
2. Inconsistent translations of repeated chorus/refrain lines (when refrain unity is required: ${
    preferences.unifyRefrains ? 'YES' : 'NO'
  }).
3. Wrong speaker/addressee gender or pronoun flips (especially critical in Arabic).
4. Untranslated foreign words or dropped meaning.

MINIMAL DIFF RULE:
- Return ONLY the line indices that genuinely need improvement.
- Do NOT rewrite lines that are already natural, accurate, and consistent.
- Never overwrite lines that are marked isEditedByUser: true.
- If every line is already strong, return { "fixes": [] }.${arabicNote}

Return strictly valid JSON:
{
  "fixes": [
    {
      "index": 1,
      "translatedText": "improved translation",
      "reason": "brief reason"
    }
  ]
}`;

  const payload = lyricLines.map((l) => ({
    index: l.index,
    section: l.sectionName || undefined,
    originalText: l.originalText,
    translatedText: l.translatedText || '',
    isEditedByUser: Boolean(l.isEditedByUser),
  }));

  const userPrompt = `${
    contextProfile
      ? `Theme: ${contextProfile.themeAndStory}\nTone: ${contextProfile.emotionalTone}\nSpeaker/Addressee: ${contextProfile.speakerAndAddressee}\n\n`
      : ''
  }SONG LINES TO REVIEW:\n${JSON.stringify(payload, null, 2)}\n\nReturn only genuine fixes as JSON.`;

  return { systemPrompt, userPrompt };
}

export function buildSingleSongLineRegeneratePrompts(params: {
  targetLine: SongLine;
  surroundingLines: SongLine[];
  contextProfile?: SongContextProfile;
  sourceLanguage: string;
  targetLanguage: string;
  arabicDialect?: ArabicDialect;
  preferences: SongPreferencesConfig;
  customDirective?: string;
}): { systemPrompt: string; userPrompt: string } {
  const {
    targetLine,
    surroundingLines,
    contextProfile,
    sourceLanguage,
    targetLanguage,
    arabicDialect = 'msa',
    preferences,
    customDirective,
  } = params;

  const sourceLangName = getLanguageName(sourceLanguage, 'en');
  const targetLangName = getLanguageName(targetLanguage, 'en');
  const isArabic = targetLanguage.toLowerCase() === 'ar';
  const arabicNote = isArabic
    ? '\n' + buildArabicPoeticSection(arabicDialect, contextProfile)
    : '';

  const systemPrompt = `You are a Master Literary Song Translator crafting alternative renderings for a single lyric line from ${sourceLangName} into ${targetLangName}.
Style Mode: ${SONG_STYLE_DESCRIPTIONS[preferences.style]}
${arabicNote}

Return:
- "translatedText": Your single best improved translation.
- "alternatives": Exactly 3 distinct stylistic alternatives (e.g., 1 more poetic/evocative, 1 clearer/simpler meaning, 1 tighter/more rhythmic).
- "explanation": Optional brief 1-sentence note in ${targetLangName} explaining the line's nuance or why this rendering fits (empty string if unnecessary).

Return strictly valid JSON:
{
  "translatedText": "...",
  "alternatives": ["...", "...", "..."],
  "explanation": "..."
}`;

  const contextBlock = surroundingLines
    .map((l) => {
      const marker = l.index === targetLine.index ? '>>> ' : '    ';
      return `${marker}[${l.index}] ${l.originalText}${
        l.translatedText ? `  =>  ${l.translatedText}` : ''
      }`;
    })
    .join('\n');

  const userPrompt = `${
    contextProfile
      ? `Theme: ${contextProfile.themeAndStory}\nTone: ${contextProfile.emotionalTone}\nSpeaker/Addressee: ${contextProfile.speakerAndAddressee}\n\n`
      : ''
  }SURROUNDING LINES:\n${contextBlock}

TARGET LINE [${targetLine.index}]: "${targetLine.originalText}"
CURRENT TRANSLATION: "${targetLine.translatedText || ''}"
${customDirective?.trim() ? `USER DIRECTION: ${customDirective.trim()}\n` : ''}
Generate 1 primary improved translation and 3 distinct alternatives as JSON.`;

  return { systemPrompt, userPrompt };
}
