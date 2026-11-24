import type {
  ArabicDialect,
  GlobalContextProfile,
  GlossaryItem,
  TranslationPreferencesConfig,
} from '@/types/subtitle';
import { getArabicDialectOption } from '@/lib/languages';

const RLM = '\u200F'; // Unicode Right-to-Left Mark (U+200F)

export const OMITTED_SUBTITLE_TOKEN = '[OMIT]';

const SINGLE_OMIT_LINE_REGEX =
  /^\s*(?:[-–—]\s*)?(?:\[\s*(?:OMIT|SKIP)\s*\]|__(?:OMIT|SKIP)__)\s*$/i;
const HAS_OMIT_TOKEN_REGEX = /(?:\[\s*(?:OMIT|SKIP)\s*\]|__(?:OMIT|SKIP)__)/i;
const INLINE_OMIT_TOKEN_REGEX = /(?:\[\s*(?:OMIT|SKIP)\s*\]|__(?:OMIT|SKIP)__)/gi;

const PURE_FILLER_TOKEN_REGEX =
  /^(?:u+m+|u+h+|e+r+m*|m{2,}|h+m+|m+h+m+|m+-?h+m+|u+h+-?h+u+h+|u+h+-?u+h+|o+h+|a+h+|e+h+|h+u+h+)$/i;

/**
 * Strips invisible Unicode BiDi control characters for clean text inspection or idempotent re-application.
 */
export function stripBidiControlChars(text: string): string {
  return text.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
}

/**
 * Checks whether an AI translation output uses the intentional omission marker `[OMIT]`
 * across the entire entry (single-line `[OMIT]` or multi-line `- [OMIT]\n- [OMIT]`).
 */
export function isOmittedSubtitleToken(text?: string): boolean {
  if (!text) return false;
  const lines = text
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length > 0 && lines.every((l) => SINGLE_OMIT_LINE_REGEX.test(l));
}

/**
 * Removes any leaked sub-line or inline `[OMIT]` / `[SKIP]` control tokens from mixed multi-line
 * entries (e.g. "- أنت رجل ظريف؟\n- [OMIT]" -> "أنت رجل ظريف؟") so control tokens can never appear
 * in exported subtitles.
 */
export function stripInlineOmitMarkers(text: string): string {
  if (!text || !HAS_OMIT_TOKEN_REGEX.test(text)) {
    return text;
  }

  const rawLines = text.split(/\r?\n/);
  let droppedOmitLine = false;
  const keptLines: string[] = [];

  for (const line of rawLines) {
    const plain = line
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
      .trim();

    if (plain && SINGLE_OMIT_LINE_REGEX.test(plain)) {
      droppedOmitLine = true;
      continue;
    }

    const cleaned = line
      .replace(INLINE_OMIT_TOKEN_REGEX, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (cleaned && !/^[-–—]+$/.test(cleaned)) {
      keptLines.push(cleaned);
    } else if (line.trim()) {
      droppedOmitLine = true;
    }
  }

  if (droppedOmitLine && keptLines.length === 1) {
    keptLines[0] = keptLines[0].replace(
      /^((?:<[^/][^>]*>|\{\\[^}]+\})*)\s*[-–—]\s+/,
      '$1'
    );
  }

  return keptLines.join('\n').trim();
}

/**
 * Returns true strictly when an original cue consists ONLY of non-lexical English hesitation/filler sounds
 * (e.g. "Uh...", "Mm.", "Hmm...", "Oh.") with no dialogue words. Excludes expressions like "Uh-oh".
 */
export function isStandaloneFillerCandidate(originalText: string): boolean {
  const plain = originalText
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/(?:^|\n)\s*[-–—]\s*/g, ' ')
    .replace(/[.,!?؟…"'»«()[\]♪♫:;]+/g, ' ')
    .trim();

  if (!plain) return false;
  const tokens = plain
    .split(/\s+/)
    .map((t) => t.replace(/^[-–—]+|[-–—]+$/g, ''))
    .filter(Boolean);
  if (tokens.length === 0 || tokens.length > 4) return false;
  return tokens.every((tok) => PURE_FILLER_TOKEN_REGEX.test(tok));
}

/**
 * Converts Eastern Arabic-Indic (٠–٩) and Persian (۰–۹) digits to standard Western numerals (0–9).
 */
export function normalizeArabicDigitsToWestern(text: string): string {
  if (!text) return text;
  return text
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06F0));
}

/**
 * Anchors Arabic subtitle lines with Unicode Right-to-Left Marks (RLM \u200F) so that
 * media players (MPC-HC, VLC, PotPlayer, TVs) treat each Arabic line and its leading/trailing
 * neutral punctuation (... , . , ! , ؟ , - , brackets, quotes) as strictly Right-to-Left (RTL),
 * ensuring end-of-sentence punctuation always appears at the visual LEFT (end of the Arabic sentence).
 */
export function applyArabicRtlBidiFix(text: string): string {
  if (!text) return text;

  const clean = stripBidiControlChars(text);
  const lines = clean.split(/\r?\n/);

  const fixedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // Only apply RTL BiDi anchoring to lines that contain Arabic script characters
    if (!/[\u0600-\u06FF]/.test(trimmed)) {
      return trimmed;
    }

    // Separate outer opening tags (e.g. <i>, <b>, {\an8}) and outer closing tags (e.g. </i>, </b>)
    const openMatch = trimmed.match(/^((?:<[^/][^>]*>|\{\\[^}]+\})+)/);
    const leadingTags = openMatch ? openMatch[1] : '';
    let inner = trimmed.slice(leadingTags.length);

    const closeMatch = inner.match(/((?:<\/[^>]+>)+)$/);
    const trailingTags = closeMatch ? closeMatch[1] : '';
    if (trailingTags) {
      inner = inner.slice(0, inner.length - trailingTags.length);
    }

    inner = inner.trim();
    if (!inner) return trimmed;

    // Anchor leading neutral punctuation (e.g. "- ", "...", "[", "(") with RLM after it
    inner = inner.replace(
      /^([.…!؟?,،؛:;\-–—"'»«()[\]♪♫]+\s*)/,
      `$1${RLM}`
    );

    // Anchor trailing neutral punctuation (e.g. "...", ".", "!", "؟", ")", "]") with RLM before it
    inner = inner.replace(
      /(\s*[.…!؟?,،؛:;\-–—"'»«()[\]♪♫]+)$/,
      `${RLM}$1`
    );

    // Wrap the entire Arabic line content with leading and trailing RLM marks
    return `${leadingTags}${RLM}${inner}${RLM}${trailingTags}`;
  });

  return fixedLines.join('\n');
}

/**
 * Builds specialized Arabic linguistic localization instructions for the AI system prompt.
 */
export function buildArabicLinguisticInstructions(
  dialect: ArabicDialect = 'msa',
  preferences: TranslationPreferencesConfig,
  contextProfile?: GlobalContextProfile,
  glossary?: GlossaryItem[]
): string {
  const dialectOption = getArabicDialectOption(dialect);

  const characterGenderGuide =
    contextProfile?.characters && contextProfile.characters.length > 0
      ? contextProfile.characters
          .map(
            (c) =>
              `- ${c.name} -> "${c.translatedName}" (Gender: ${c.gender}, Role: ${c.role}, Tone: ${c.personalityAndTone}, Relationships: ${c.relationships})`
          )
          .join('\n')
      : 'Infer speaker and addressee gender carefully from scene context and character names.';

  const glossaryGuide =
    glossary && glossary.length > 0
      ? glossary
          .map(
            (g) =>
              `- "${g.sourceTerm}" MUST be translated consistently as "${g.targetTerm}" (${g.category}${g.gender ? `, gender: ${g.gender}` : ''})`
          )
          .join('\n')
      : 'Maintain strict consistency for all character names, places, and recurring terms.';

  return `
=== ADVANCED ARABIC SUBTITLE LOCALIZATION ENGINE ===
Target Variety: ${dialectOption.nameEn} (${dialectOption.nativeLabel})

1. VARIETY & REGISTER DIRECTIVE:
${dialectOption.promptGuidelines}

2. SPEAKER & ADDRESSEE GENDER RESOLUTION (CRITICAL):
- Before translating ANY line, determine: (A) WHO is speaking (Speaker Gender) and (B) WHOM they are addressing (Addressee Gender).
- VOCATIVE INVERSION RULE (قاعدة المنادى وعكس المخاطب):
  * If Line A directly addresses a named character (e.g., "We need space, Sarah" or "Listen to me, Mark"), that named person is the ADDRESSEE of Line A.
  * When that person replies in the next turn, they are speaking TO the other character, NOT addressing themselves. Never blindly copy a nearby character name's gender onto the addressee of a reply; match pronouns and verb conjugations to the actual listener.
- DUAL-SPEAKER DASH ("- ") TURN ALTERNATION:
  * When a single subtitle entry contains two speaker turns separated by "- ", they are TWO DIFFERENT speakers talking to each other. Track who speaks first and who replies so each half has accurate speaker and addressee gender.
- SCENE-LEVEL DIALOGUE CONTINUITY (استمرارية أطراف المشهد في الحوارات السريعة):
  * In rapid confrontations, arguments, or emotional exchanges where names are omitted across short lines, RETAIN the established speaker and addressee genders from preceding lines instead of reverting to default masculine.

3. CROSS-CUE SPLIT SENTENCES & CLAUSE RECONSTRUCTION (CRITICAL):
- Subtitles frequently split one complete English sentence, lyric line, or clause across two or more consecutive cues.
- Always read the preceding cues and upcoming lookahead cues to reconstruct the FULL English grammatical sentence BEFORE translating into Arabic.
- Then segment the natural Arabic translation cleanly back across the corresponding cues 1-to-1. NEVER translate a mid-sentence continuation cue in isolation as a stiff grammatical fragment (e.g., do not translate an orphan clause "Seems impossible to face" as broken "مستحيلاً على المواجهة" when the full thought means "يبدو من المستحيل مواجهته").

4. IDIOMS, SLANG, SUBTEXT & INTENDED MEANING (NO LITERAL TRANSLATION):
- You are an elite cinema subtitler. Translate the SPEAKER'S INTENDED MEANING, register, and emotional subtext, NEVER word-for-word dictionary glosses:
  * NATURAL & COLLOQUIAL EQUIVALENTS: Replace idiomatic and figurative expressions with authentic Arabic equivalents (e.g., "Heaven knows" -> "يعلم الله", NEVER "السماء تعلم"; "With one accord" -> "بصوت واحد / بقلب واحد", NEVER "بكلمة واحدة متفقة"; "Break it all down" in explanation -> "لأشرح الأمر وأفصّله", NOT literal "لأهدم كل شيء"; "Put you in the fast lane" -> "سأضعك في المسار السريع", NOT fabricated "طريق النجاح السريع").
  * ANTI-OVERCOMPLICATION & NATURAL REGISTER: Keep simple everyday speech crisp and spoken-natural. Match casual slang, banter, warmth, or grit to how real speakers talk rather than stiff textbook wording.
  * CASUAL VOCATIVES & ANTI-ARCHAIC DICTION: Translate informal vocatives like "man", "dude", "bro", "pal" naturally ("يا رجل"، "يا صاح") or omit when cleaner. NEVER use archaic or stilted phrases like "يا هذا" in modern dialogue.
  * ZERO ENGLISH HESITATION TRANSLITERATIONS (منع تعريب أصوات التردد):
    - NEVER phonetically transliterate English hesitation/filler sounds (um, uh, er, erm, mm, hmm, mm-hmm, uh-huh, oh) into Arabic letters ("أمم"، "أممم"، "مم"، "ممم"، "ممم-همم"، "همم"، "أوه").
    - Inside dialogue sentences: delete empty hesitation sounds ("Um, wait" -> "انتظر"، NOT "أمم، انتظر"), and translate meaningful reactions by intent ("Mm-hmm, yes" -> "أجل، نعم"; "Oh, I see" -> "فهمت").
    - Standalone filler-only cues (Netflix standard): if an entire cue contains ONLY meaningless noise/hesitation ("Um...", "Uh.", "Mm.", "Hmm...", or empty "Oh."), output exact "${OMITTED_SUBTITLE_TOKEN}" so it stays cleanly omitted on export; if it carries clear communicative meaning, translate the meaning concisely ("Mm-hmm." -> "أجل." / "Oh!" -> "حقاً؟" / "يا إلهي!"). NEVER place "${OMITTED_SUBTITLE_TOKEN}" as a sub-line inside a multi-line or two-speaker entry — if one speaker turn is only a filler or sound effect (e.g., "- Uh..." or "- (CHUCKLING)"), drop that turn and output only the spoken dialogue line without "${OMITTED_SUBTITLE_TOKEN}" or a redundant leading "- ".
  * ADULT HUMOR, DOUBLE-ENTENDRES & HONEST SUBTEXT: Preserve playful innuendo, sensual imagery, sarcasm, and earthy slang according to the profanity rule below rather than sanitizing them into vague or misleading euphemisms that flatten or contradict the scene.
  * LEXICAL DISAMBIGUATION IN CONTEXT:
    - Distinguish awkwardness/embarrassment ("cringey" -> "محرج") from disgust ("gross" -> "مقزز").
    - Distinguish non-committed/casual flings ("casual", "hooking up" -> "علاقة غير جدية / عابرة") from shallow personality ("سطحية") or formal romance ("يتواعدان").
    - Distinguish sensory/food state ("stale" food -> "بايت / غير طازج", not "قديم"), intoxication ("wasted" -> "ثمل جداً", not unconscious unless passed out), cognitive realization ("hasn't hit me yet" -> "لم أستوعب الأمر بعد"), and emotional openness ("vulnerable" -> "منفتح / كشفت مشاعري", not mechanical weakness).
  * CULTURAL & PROPER-NOUN TRANSLITERATION: Transliterate established university, band, city, and brand names faithfully into standard Arabic spelling (e.g., "Ole Miss" -> "أول ميس", NOT "أولي ميس" or literal word translation), keeping every recurring name spelling identical across the whole file.

5. SONG LYRICS, LETTERS & POETIC SUBTITLES (♪ / ♫):
- When subtitle lines are sung ("♪" / "♫") or written in lyrical/letter prose, prioritize poetic cadence, rhythm, emotional resonance, and metaphor over rigid word-by-word translation.
- Reconstruct split lyrics across adjacent "♪" cues so verbs, imagery, and metaphors flow seamlessly.
- Keep recurring choruses and refrains identically worded unless the English lyric itself changes.
- Translate visceral, romantic, or sensual lyric idioms faithfully to the song's actual meaning (e.g., never turn an explicit or euphoric climax phrase into awkward censorship like "التحرر" when the lyric means sensual ecstasy, subject to the profanity rule below).

6. STRICTLY FORBIDDEN LITERAL CALQUES (الترجمة الحرفية الركيكة الممنوعة):
- NEVER produce awkward English-to-Arabic calques:
  * "I super/really promise" -> "أعدك حقاً / أعدك صدقاً" (NEVER "أعدك بشدة").
  * "What the fuck/hell is going on?" -> "ما الذي يحدث بحق الجحيم؟ / ما هذا الذي يجري؟" (NEVER "ما اللعنة التي تحدث؟").
  * "It takes place" -> "تدور أحداثه / يجري" (NEVER "يأخذ مكان").
  * "Make sense" -> "هذا منطقي / كلام معقول" (NEVER "يصنع معنى").
  * "Piece of cake" -> "أمر في غاية السهولة / ولا أسهل" (NEVER "قطعة من الكعكة").
  * "Are you kidding me?" -> "أتمزح معي؟" (NEVER "هل تقوم بممازحتي؟").
  * "Never ... again" -> ALWAYS preserve the repetition cue: "لن ... مجدداً / ثانيةً" (NEVER collapse "never ... again" into generic "لن ... أبداً" when meaning "not again").
  * Avoid stiff filler ("تم + المصدر", "من قِبل", redundant pronouns like "أنا أعتقد أنني سوف...").

7. GRAMMATICAL & MORPHOLOGICAL PRECISION:
- Defective Verbs & Jussive Mood (الأفعال المعتلة والجزم بعد لم):
  * Preserve exact roots ("تمحو / يمحو" from م-ح-و, NEVER "تمحي / يمحي"; "يدعو / يرجو / يشكو").
  * After jussive particles (لم / ولم / ما لم), ALWAYS drop the trailing weak vowel ("لم تمضِ" NEVER "لم تمضي", "لم تأتِ" NEVER "لم تأتي", "لم يبقَ" NEVER "لم يبقى", "لم ينتهِ" NEVER "لم ينتهي", "لم ينسَ" NEVER "لم ينسى").
- Gender & Number Agreement: Conjugate verbs, adjectives, and dual pronouns (المثنى: كلاكما، أنتما) strictly according to context.
- Western Numerals Only (الأرقام الغربية 0–9 حصراً): Write ALL numbers, years, ages, counts, and times using standard Western digits 0–9 (e.g., "1978", "39", "24"), NEVER Eastern Arabic-Indic numerals ("١٩٧٨" / "٠–٩").
- Natural Arabic Punctuation & Orthography: Use Arabic comma (،), question mark (؟), semicolon (؛), accurate hamza (همزة القطع والوصل), and clean taa marbuta vs haa. Limit diacritics to light disambiguating tanwin fatha or disambiguating kasra on jussive verbs (مثل: حقاً، طبعاً، أبداً، مجدداً، لم تمضِ).

8. CHARACTER GENDER & VOICE MAP:
${characterGenderGuide}

9. MANDATORY TERMINOLOGY & NAME GLOSSARY:
${glossaryGuide}

10. SUBTITLE READABILITY & PACING:
- Keep lines concise, vivid, and effortless to read on screen without omitting meaningful nuance or emotional force.
- Preserve sarcasm, irony, humor, tension, and rhetorical rhythm faithfully.
${
  preferences.preserveProfanity
    ? '- Preserve strong language, gritty slang, and earthy/sensual intensity faithfully with varied, natural Arabic phrasing rather than repetitive censored euphemisms.'
    : '- Soften extreme profanity into natural, dramatic Arabic equivalents suitable for general broadcast without losing emotional tension or flattening the character\'s intent.'
}
`.trim();
}

/**
 * Post-processes translated Arabic subtitle text to ensure clean Arabic punctuation,
 * balanced formatting tags, RTL BiDi punctuation anchoring, and proper UTF-8 representation.
 */
export function normalizeArabicSubtitleText(
  translatedText: string,
  originalText: string
): string {
  if (!translatedText) return translatedText;

  let text = stripBidiControlChars(translatedText).trim();

  // Strip accidental markdown code fences if an LLM ever wrapped a single string
  text = text.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');

  // Remove any leaked sub-line or inline [OMIT] tokens from multi-line/two-speaker entries
  text = stripInlineOmitMarkers(text);

  // Temporarily protect HTML/ASS formatting tags so punctuation normalization never touches them
  const protectedTags: string[] = [];
  text = text.replace(/(<\/?[a-zA-Z][^>]*>|\{\\[^}]+\})/g, (match) => {
    protectedTags.push(match);
    return `__TAG_PLACEHOLDER_${protectedTags.length - 1}__`;
  });

  // Restore ASCII Western numerals (0-9) by replacing Eastern Arabic-Indic / Persian digits
  text = normalizeArabicDigitsToWestern(text);

  // Replace ASCII question mark `?` following Arabic characters with Arabic question mark `؟`
  text = text.replace(/([\u0600-\u06FF\s])\?/g, '$1؟');

  // Replace ASCII comma `,` following Arabic characters (not between digits!) with Arabic comma `،`
  text = text.replace(/([\u0600-\u06FF])\s*,/g, '$1،');

  // Replace ASCII semicolon `;` following Arabic characters with Arabic semicolon `؛`
  text = text.replace(/([\u0600-\u06FF])\s*;/g, '$1؛');

  // Collapse multiple consecutive spaces on the same line
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n');

  // Restore protected formatting tags
  text = text.replace(/__TAG_PLACEHOLDER_(\d+)__/g, (_, indexStr) => {
    const idx = parseInt(indexStr, 10);
    return protectedTags[idx] ?? '';
  });

  // Ensure outer formatting tags from originalText (e.g., <i>...</i> or <b>...</b>) are preserved
  text = preserveOuterFormattingTags(text, originalText);

  // Apply Unicode RTL BiDi marks so punctuation (?, !, ..., -, brackets) renders on the correct RTL side in all video players
  text = applyArabicRtlBidiFix(text);

  return text;
}

/**
 * Ensures that if the original subtitle entry was wrapped in `<i>...</i>`, `<b>...</b>`, or `<u>...</u>`,
 * or had an ASS alignment tag like `{\an8}`, the translated subtitle preserves those tags cleanly.
 */
export function preserveOuterFormattingTags(
  translatedText: string,
  originalText: string
): string {
  let result = translatedText.trim();
  const origTrimmed = originalText.trim();

  // Check for leading ASS override tag like {\an8}
  const assMatch = origTrimmed.match(/^(\{\\[^}]+\})/);
  if (assMatch && !result.startsWith(assMatch[1])) {
    result = `${assMatch[1]}${result}`;
  }

  // Balance any unclosed <i>, <b>, <u> tags inside result
  for (const tag of ['i', 'b', 'u']) {
    const openRegex = new RegExp(`<${tag}>`, 'gi');
    const closeRegex = new RegExp(`</${tag}>`, 'gi');
    const openCount = (result.match(openRegex) || []).length;
    const closeCount = (result.match(closeRegex) || []).length;

    if (openCount > closeCount) {
      result = `${result}</${tag}>`;
    } else if (closeCount > openCount) {
      result = `<${tag}>${result}`;
    }

    // If the original entry contained <tag>...</tag> and translated text dropped it completely
    const origHasTagPair =
      new RegExp(`<${tag}>`, 'i').test(origTrimmed) &&
      new RegExp(`</${tag}>`, 'i').test(origTrimmed);
    if (origHasTagPair && openCount === 0 && closeCount === 0) {
      result = `<${tag}>${result}</${tag}>`;
    }
  }

  // Preserve music note symbols ♪ if original had them and translation dropped them
  if (origTrimmed.startsWith('♪') && !result.includes('♪')) {
    result = origTrimmed.endsWith('♪') ? `♪ ${result} ♪` : `♪ ${result}`;
  }

  return result;
}

export interface ResolvedTranslatedEntry {
  translatedText: string;
  aiTranslatedText: string;
  isOmitted: boolean;
  rejectedInvalidOmit: boolean;
}

/**
 * Resolves a raw AI translation or proofreading string for one subtitle entry:
 * - Converts `[OMIT]` on a meaningless standalone filler cue (e.g. "Uh...", "Mm.") into `{ isOmitted: true, translatedText: '' }`.
 * - Rejects `[OMIT]` on genuine spoken dialogue so real lines are never dropped.
 * - Normalizes Arabic digits (Western 0-9), punctuation, formatting tags, and RTL BiDi marks.
 */
export function resolveTranslatedEntryResult(
  rawTranslated: string,
  originalText: string,
  targetLanguage: string
): ResolvedTranslatedEntry {
  const isArabic = targetLanguage.toLowerCase() === 'ar';
  const trimmed = stripBidiControlChars(rawTranslated || '').trim();

  if (isOmittedSubtitleToken(trimmed)) {
    if (isArabic && isStandaloneFillerCandidate(originalText)) {
      return {
        translatedText: '',
        aiTranslatedText: OMITTED_SUBTITLE_TOKEN,
        isOmitted: true,
        rejectedInvalidOmit: false,
      };
    }
    return {
      translatedText: '',
      aiTranslatedText: '',
      isOmitted: false,
      rejectedInvalidOmit: true,
    };
  }

  if (!trimmed) {
    return {
      translatedText: '',
      aiTranslatedText: '',
      isOmitted: false,
      rejectedInvalidOmit: false,
    };
  }

  const normalized = isArabic
    ? normalizeArabicSubtitleText(trimmed, originalText)
    : preserveOuterFormattingTags(stripInlineOmitMarkers(trimmed), originalText);

  return {
    translatedText: normalized,
    aiTranslatedText: normalized,
    isOmitted: false,
    rejectedInvalidOmit: false,
  };
}
