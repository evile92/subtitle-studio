import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import { parseSrtContent, validateRawSrtInput } from '@/lib/srt/parser';
import { formatSrtContent } from '@/lib/srt/formatter';
import {
  ARABIC_DIALECTS,
  detectLanguageFromText,
  getArabicDialectOption,
  isRtlLanguage,
  SUPPORTED_LANGUAGES,
} from '@/lib/languages';
import {
  OMITTED_SUBTITLE_TOKEN,
  applyArabicRtlBidiFix,
  buildArabicLinguisticInstructions,
  isOmittedSubtitleToken,
  isStandaloneFillerCandidate,
  normalizeArabicDigitsToWestern,
  normalizeArabicSubtitleText,
  resolveTranslatedEntryResult,
  stripBidiControlChars,
  stripInlineOmitMarkers,
} from '@/lib/translation/arabic-engine';
import { buildAnalysisSystemPrompt } from '@/lib/translation/context-analyzer';
import {
  buildBatchTranslationPrompts,
  buildSingleEntryRegeneratePrompts,
} from '@/lib/translation/prompts';
import { createContextualBatches } from '@/lib/translation/chunker';
import { validateAndRepairTranslations } from '@/lib/translation/validator';
import {
  executeTranslationPipeline,
  regenerateSingleSubtitleEntry,
  translateSingleBatchStateless,
} from '@/lib/translation/pipeline';
import {
  buildProofreadBatchPrompts,
  detectEntriesNeedingProofread,
  proofreadSubtitleJob,
} from '@/lib/translation/proofreader';
import { deleteJob, getJob, saveJob } from '@/lib/storage/job-store';
import { UI_TRANSLATIONS } from '@/lib/i18n/translations';
import { SAMPLE_SUBTITLE_FILES } from '@/lib/sample-subtitles';
import { buildPreTranslatedDemoJob } from '@/lib/demo-jobs';
import type { AIProviderAdapter, AIGenerateRequest, AIGenerateResponse } from '@/lib/ai/types';
import * as providersModule from '@/lib/ai/providers';
import {
  ConfigurableAIProviderAdapter,
  extractJsonFromResponse,
  createAdapterFromUserConfig,
  getPublicAIConfigState,
  resolveRequestAIAdapter,
} from '@/lib/ai/providers';
import {
  isPermittedLocalLoopbackBaseUrl,
  resolveSafeDeepSeekBaseUrl,
  validateCustomBaseUrl,
} from '@/lib/security/url-safety';
import { applyUserConfigToAIState, maskApiKey } from '@/lib/storage/client-config';
import { DEFAULT_MODELS as SHARED_DEFAULT_MODELS } from '@/lib/ai/models';
import {
  deleteClientJob,
  flushClientJobPersistence,
  getClientJob,
  hydrateClientJobsFromIndexedDB,
  listClientJobSummaries,
  resetClientJobStoreForTesting,
  saveClientJob,
} from '@/lib/storage/client-job-store';
import type { TranslationJob, TranslationPreferencesConfig } from '@/types/subtitle';
import type { SongJob, SongPreferencesConfig } from '@/types/song';
import {
  detectSongInputFormat,
  parseLrcLyrics,
  parsePlainLyrics,
  parseSrtLyrics,
  parseSongInput,
} from '@/lib/songs/parser';
import {
  formatSongAsLrc,
  formatSongAsSrt,
  formatSongAsText,
} from '@/lib/songs/formatter';
import { buildSongTranslationPrompts } from '@/lib/songs/prompts';
import {
  analyzeSongStateless,
  proofreadSongStateless,
  regenerateSongLineStateless,
  translateSongLinesStateless,
} from '@/lib/songs/engine';
import {
  applyLinearTransform,
  decodeSubtitleBytes,
  findActiveCuesAtTime,
  findRecommendedAnchorIndices,
  fpsConversionScale,
  isLikelyNonDialogueCue,
  parseFlexibleTimeToMs,
  parseTimedSubtitle,
  serializeTimedSubtitle,
  syncFromReference,
  transformFromAnchors,
} from '@/lib/srt/sync';
import {
  extractYouTubeVideoId,
  parseYouTubeTranscriptPayload,
} from '@/lib/srt/youtube';

const DEFAULT_PREFS: TranslationPreferencesConfig = {
  style: 'natural',
  preserveMeaning: true,
  prioritizeNaturalDialogue: true,
  preserveHumorAndSarcasm: true,
  translateIdiomsByMeaning: true,
  preserveProfanity: true,
  preserveCulturalReferences: true,
  maintainConsistentNames: true,
  batchSize: 10,
  contextOverlapSize: 3,
};

/**
 * Deterministic test adapter that inspects the incoming prompt (context analysis, batch translation,
 * or single-line regeneration) and returns structured JSON responses so we can verify every stage
 * of the contextual translation pipeline, chunking, glossary persistence, and failure recovery.
 */
class ContextualTestAIAdapter implements AIProviderAdapter {
  readonly provider = 'gemini' as const;
  readonly model = 'gemini-2.5-flash';
  public analysisPromptsReceived: string[] = [];
  public batchPromptsReceived: Array<{ system: string; user: string }> = [];
  public failOnBatchCallNumber: number | null = null;
  public omitFirstSequenceOnce = false;
  private batchCallCounter = 0;

  isConfigured(): boolean {
    return true;
  }

  getMissingConfigMessage(): string {
    return '';
  }

  async generateText(request: AIGenerateRequest): Promise<AIGenerateResponse> {
    // 1. Global Context Analysis or Multi-Segment Synthesis
    if (request.systemPrompt.includes('Chief Audiovisual Script Analyst')) {
      this.analysisPromptsReceived.push(request.userPrompt);
      const responseJson = {
        detectedSourceLanguageCode: 'en',
        subjectAndStoryline:
          'Detective Elena Vance confronts her former partner Marcus Thorne in Cairo after the Aegis Syndicate compromises Project Horizon.',
        narrativeContextAndGenre: 'Noir Crime Thriller / Mystery Drama',
        overallTone: 'Tense, sarcastic, urgent',
        speechPatternsSummary:
          'Elena uses sharp sarcasm and idioms; Marcus speaks urgently and directly.',
        plotDevelopments: [
          'Marcus returns to Cairo chased by the Aegis Syndicate.',
          'Project Horizon and Director Vance’s ledger are compromised.',
          'Elena agrees to help Marcus protect the Glass Archive key.',
        ],
        arabicLocalizationGuidance:
          'Elena is female (use feminine addressing أنتِ/لكِ when Marcus speaks to her); Marcus is male (use masculine addressing أنتَ/لكَ when Elena speaks to him).',
        characters: [
          {
            name: 'Elena',
            translatedName: 'إيلينا',
            gender: 'female',
            role: 'Detective',
            personalityAndTone: 'Sharp, sarcastic, guarded',
            formalityLevel: 'informal',
            relationships: 'Former partner of Marcus',
          },
          {
            name: 'Marcus',
            translatedName: 'ماركوس',
            gender: 'male',
            role: 'Operative',
            personalityAndTone: 'Urgent, pragmatic',
            formalityLevel: 'informal',
            relationships: 'Former partner seeking Elena’s help',
          },
        ],
        idiomsAndNuances: [
          {
            sequenceNumbers: [4],
            originalExpression: 'Piece of cake',
            type: 'sarcasm',
            intendedMeaning: 'Ironic remark meaning it is dangerously reckless, not easy.',
            recommendedTranslationStrategy: 'Translate sarcastically as أمر في غاية السهولة، أليس كذلك؟',
          },
          {
            sequenceNumbers: [6],
            originalExpression: 'barking up the wrong tree',
            type: 'idiom',
            intendedMeaning: 'Mistakenly looking for help from the wrong person.',
            recommendedTranslationStrategy: 'Use natural Arabic idiom أنت تطرق الباب الخطأ',
          },
        ],
        glossary: [
          {
            sourceTerm: 'Elena',
            targetTerm: 'إيلينا',
            category: 'character',
            gender: 'female',
          },
          {
            sourceTerm: 'Marcus',
            targetTerm: 'ماركوس',
            category: 'character',
            gender: 'male',
          },
          {
            sourceTerm: 'Aegis Syndicate',
            targetTerm: 'نقابة إيجيس',
            category: 'organization',
            gender: 'female',
          },
          {
            sourceTerm: 'Project Horizon',
            targetTerm: 'مشروع الأفق',
            category: 'terminology',
            gender: 'male',
          },
        ],
      };

      return {
        content: JSON.stringify(responseJson),
        provider: this.provider,
        model: this.model,
      };
    }

    // 2. Single-entry regeneration
    if (request.userPrompt.includes('TARGET SUBTITLE ENTRY TO REGENERATE')) {
      const seqMatch = request.userPrompt.match(/Sequence:\s*#(\d+)/);
      const seq = seqMatch ? parseInt(seqMatch[1], 10) : 1;
      return {
        content: JSON.stringify({
          sequence: seq,
          translatedText: 'لم أتوقع قط أنك ستعود إلى هنا يا ماركوس.',
          alternatives: [
            'ما كنت لأظن أنك ستعود يوماً.',
            'لم يخطر ببالي أنك ستعود.',
          ],
          reasoning: 'Refined with deeper dramatic emphasis and masculine addressee agreement.',
        }),
        provider: this.provider,
        model: this.model,
      };
    }

    // 2b. Second-pass AI Proofreading & Linguistic Review
    if (
      request.userPrompt.includes(
        'SUBTITLE ENTRIES FOR SECOND-PASS PROOFREADING'
      )
    ) {
      const firstBracket = request.userPrompt.indexOf('[');
      const lastBracket = request.userPrompt.lastIndexOf(']');
      const items = JSON.parse(
        request.userPrompt.slice(firstBracket, lastBracket + 1)
      ) as Array<{
        sequence: number;
        originalText: string;
        currentTranslation: string;
      }>;

      const corrections = items.map((item) => {
        const revised = item.currentTranslation
          .replace(/Syndicate/gi, 'النقابة')
          .replace(/quickly/gi, 'بسرعة')
          .replace(/انشاء الله/g, 'إن شاء الله')
          .replace(/يأخذ مكان/g, 'يحدث');
        return {
          sequence: item.sequence,
          revisedText: revised,
          reason: 'تعريب الكلمات الإنجليزية المتبقية وتصحيح الإملاء والنحو',
        };
      });

      return {
        content: JSON.stringify({ corrections }),
        provider: this.provider,
        model: this.model,
      };
    }

    // 3. Batch translation
    this.batchCallCounter++;
    this.batchPromptsReceived.push({
      system: request.systemPrompt,
      user: request.userPrompt,
    });

    if (
      this.failOnBatchCallNumber !== null &&
      this.batchCallCounter === this.failOnBatchCallNumber
    ) {
      throw new Error('Simulated temporary network interruption during batch processing');
    }

    // Extract the JSON array of target entries from the userPrompt
    const marker = '=== TARGET SUBTITLE BATCH TO TRANSLATE';
    const markerIdx = request.userPrompt.indexOf(marker);
    const afterMarker = markerIdx !== -1 ? request.userPrompt.slice(markerIdx) : request.userPrompt;
    const firstBracket = afterMarker.indexOf('[');
    const endContextMarker = afterMarker.indexOf('=== UPCOMING LOOKAHEAD');
    const jsonSlice =
      endContextMarker !== -1
        ? afterMarker.slice(firstBracket, endContextMarker).trim()
        : afterMarker.slice(firstBracket, afterMarker.lastIndexOf(']') + 1).trim();

    const batchItems = JSON.parse(jsonSlice) as Array<{
      sequence: number;
      originalText: string;
    }>;

    const arabicMap: Record<string, string> = {
      'I never thought you would come back.': 'لم أتوقع أنك ستعود.',
      'I had no other choice.': 'لم يكن لدي خيار آخر.',
    };

    let itemsToReturn = batchItems;
    if (this.omitFirstSequenceOnce && batchItems.length > 1) {
      this.omitFirstSequenceOnce = false;
      itemsToReturn = batchItems.slice(1);
    }

    const translations = itemsToReturn.map((item) => {
      const trimmedOrig = item.originalText.trim();
      let translated = arabicMap[trimmedOrig];
      if (!translated) {
        if (trimmedOrig.includes('Piece of cake')) {
          translated = 'إيلينا: يا للروعة! وقررت أن تجلبهم إلى عتبة بابي؟ أمر في غاية السهولة، أليس كذلك؟';
        } else if (trimmedOrig.includes('barking up the wrong tree')) {
          translated = 'إيلينا: أنت تطرق الباب الخطأ إن كنت تظن أنني سأغطي عليك مجدداً.';
        } else if (trimmedOrig.includes('Aegis Syndicate')) {
          translated = 'ماركوس: لم يكن لدي خيار آخر يا إيلينا.\nلقد عثرت عليّ نقابة إيجيس.';
        } else if (trimmedOrig.includes('Project Horizon')) {
          translated = 'ماركوس: توقفي عن السخرية. تعلمين أنني لن أخاطر بحياتكِ إلا إذا اختُرق مشروع الأفق.';
        } else {
          translated = `ترجمة سياقية للمقطع رقم ${item.sequence} (إيلينا / ماركوس - مشروع الأفق)`;
        }
      }
      return {
        sequence: item.sequence,
        translatedText: translated,
      };
    });

    return {
      content: JSON.stringify({
        translations,
        newGlossaryTerms: [],
      }),
      provider: this.provider,
      model: this.model,
    };
  }

  async generateStructured<T>(
    request: AIGenerateRequest,
    schema: z.ZodType<T>
  ): Promise<{ data: T; provider: 'gemini'; model: string }> {
    const res = await this.generateText(request);
    const parsed = extractJsonFromResponse(res.content);
    const validated = schema.parse(parsed);
    return {
      data: validated,
      provider: this.provider,
      model: this.model,
    };
  }
}

describe('Subtitle Studio — Full Acceptance & Engineering Suite', () => {
  it('Test 1: Basic Translation — Parses English SRT and generates exact valid Arabic SRT', async () => {
    const sampleEnglishSrt = `1
00:00:01,200 --> 00:00:03,500
I never thought you would come back.

2
00:00:04,000 --> 00:00:06,200
I had no other choice.
`;

    const parsed = parseSrtContent(sampleEnglishSrt, 'basic.srt');
    assert.equal(parsed.isValid, true);
    assert.equal(parsed.totalEntries, 2);
    assert.equal(parsed.detectedLanguage, 'en');

    const jobId = `test_basic_${Date.now()}`;
    const job: TranslationJob = {
      id: jobId,
      fileName: 'basic.srt',
      fileSize: sampleEnglishSrt.length,
      format: 'srt',
      sourceLanguage: 'en',
      detectedSourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      stage: 'parsing',
      progressPercent: 5,
      translatedCount: 0,
      totalEntries: parsed.entries.length,
      currentBatch: 0,
      totalBatches: 1,
      entries: parsed.entries,
      glossary: [],
      batches: [],
      logs: [],
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveJob(job);

    const testAdapter = new ContextualTestAIAdapter();
    const completed = await executeTranslationPipeline(jobId, testAdapter);

    assert.equal(completed.stage, 'completed');
    assert.equal(completed.translatedCount, 2);
    assert.equal(stripBidiControlChars(completed.entries[0].translatedText!), 'لم أتوقع أنك ستعود.');
    assert.equal(stripBidiControlChars(completed.entries[1].translatedText!), 'لم يكن لدي خيار آخر.');

    const exportedSrt = formatSrtContent(completed.entries);
    const expectedSrt = `1
00:00:01,200 --> 00:00:03,500
لم أتوقع أنك ستعود.

2
00:00:04,000 --> 00:00:06,200
لم يكن لدي خيار آخر.
`;
    assert.equal(stripBidiControlChars(exportedSrt), expectedSrt);
    // Also verify Unicode RLM (\u200F) marks are embedded for RTL video player punctuation rendering
    assert.ok(exportedSrt.includes('\u200F'));

    deleteJob(jobId);
  });

  it('Test 2: Contextual Accuracy — Analyzes full script before translation and localizes idioms, sarcasm & gender', async () => {
    const noirSample = SAMPLE_SUBTITLE_FILES[0];
    const parsed = parseSrtContent(noirSample.content, noirSample.fileName);
    assert.equal(parsed.isValid, true);
    assert.equal(parsed.totalEntries, 12);

    const jobId = `test_context_${Date.now()}`;
    const job: TranslationJob = {
      id: jobId,
      fileName: noirSample.fileName,
      fileSize: noirSample.content.length,
      format: 'srt',
      sourceLanguage: 'en',
      detectedSourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: { ...DEFAULT_PREFS, batchSize: 6, contextOverlapSize: 3 },
      stage: 'parsing',
      progressPercent: 5,
      translatedCount: 0,
      totalEntries: parsed.entries.length,
      currentBatch: 0,
      totalBatches: 0,
      entries: parsed.entries,
      glossary: [],
      batches: [],
      logs: [],
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveJob(job);

    const testAdapter = new ContextualTestAIAdapter();
    const completed = await executeTranslationPipeline(jobId, testAdapter);

    // Confirm Stage B ran BEFORE Stage D and analyzed all 12 entries
    assert.ok(completed.contextProfile);
    assert.equal(completed.contextProfile.analyzedEntryCount, 12);
    assert.equal(completed.contextProfile.characters.length, 2);
    assert.ok(completed.glossary.some((g) => g.sourceTerm === 'Aegis Syndicate' && g.targetTerm === 'نقابة إيجيس'));

    // Confirm Batch 2 received Preceding Dialogue Context (with already-translated text from Batch 1)
    assert.ok(testAdapter.batchPromptsReceived.length >= 2);
    assert.ok(
      testAdapter.batchPromptsReceived[1].user.includes('PRECEDING DIALOGUE CONTEXT')
    );
    assert.ok(
      testAdapter.batchPromptsReceived[1].user.includes('Already Translated:')
    );

    // Confirm idioms ("Piece of cake", "barking up the wrong tree") were localized by intended meaning, not literally
    const entry4 = completed.entries.find((e) => e.sequence === 4);
    const entry6 = completed.entries.find((e) => e.sequence === 6);
    assert.ok(entry4?.translatedText?.includes('أمر في غاية السهولة'));
    assert.ok(!entry4?.translatedText?.includes('قطعة من الكعكة'));
    assert.ok(entry6?.translatedText?.includes('تطرق الباب الخطأ'));

    deleteJob(jobId);
  });

  it('Test 3: Long Subtitle Files — Multi-pass full-file analysis & overlapping contextual chunking for 420 entries', async () => {
    // Generate a 420-entry movie subtitle file
    const blocks: string[] = [];
    for (let i = 1; i <= 420; i++) {
      const startSec = i * 3;
      const endSec = startSec + 2;
      const pad = (n: number) => String(n).padStart(2, '0');
      const startH = pad(Math.floor(startSec / 3600));
      const startM = pad(Math.floor((startSec % 3600) / 60));
      const startS = pad(startSec % 60);
      const endH = pad(Math.floor(endSec / 3600));
      const endM = pad(Math.floor((endSec % 3600) / 60));
      const endS = pad(endSec % 60);

      blocks.push(
        `${i}\n${startH}:${startM}:${startS},100 --> ${endH}:${endM}:${endS},800\nELENA: Line ${i} about Project Horizon with Marcus.`
      );
    }
    const longSrt = blocks.join('\n\n');
    const parsed = parseSrtContent(longSrt, 'long_movie.srt');
    assert.equal(parsed.totalEntries, 420);

    const batches = createContextualBatches(parsed.entries, {
      batchSize: 50,
      contextOverlapSize: 5,
    });
    assert.ok(batches.length >= 8);
    // Verify overlapping context windows between adjacent batches
    assert.equal(batches[0].precedingContextSequences.length, 0);
    assert.equal(batches[0].followingContextSequences.length, 5);
    assert.equal(batches[1].precedingContextSequences.length, 5);
    assert.equal(batches[1].followingContextSequences.length, 5);

    // Verify all 420 sequences are covered without any gap or duplicate
    const allCoveredSeqs = batches.flatMap((b) => b.entrySequences);
    assert.equal(allCoveredSeqs.length, 420);
    assert.equal(allCoveredSeqs[0], 1);
    assert.equal(allCoveredSeqs[419], 420);
  });

  it('Test 4: SRT Integrity — Sequence numbers, timestamps, entry count, and formatting tags are 100% preserved', () => {
    const parsed = parseSrtContent(SAMPLE_SUBTITLE_FILES[0].content, 'integrity.srt');

    // Simulate a slightly messy AI output where timestamp was altered and a closing </i> tag was forgotten
    const messyTranslated = parsed.entries.map((e) => ({
      ...e,
      startTime: e.sequence === 3 ? '99:99:99,999' : e.startTime,
      translatedText:
        e.sequence === 1
          ? '<i>[صوت رعد في الأفق]' // Missing closing </i>
          : `ترجمة المقطع ${e.sequence} لإيلينا وماركوس`,
    }));

    const { repairedEntries, report } = validateAndRepairTranslations({
      originalEntries: parsed.entries,
      translatedEntries: messyTranslated,
      glossary: [
        {
          id: 'g1',
          sourceTerm: 'Elena',
          targetTerm: 'إيلينا',
          category: 'character',
        },
      ],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
    });

    assert.equal(report.isValidSrtStructure, true);
    assert.equal(report.sequenceIntegrityMatch, true);
    assert.equal(report.timestampIntegrityMatch, true);
    assert.equal(repairedEntries.length, parsed.entries.length);

    // Verify timestamp #3 was automatically restored to exact original
    assert.equal(repairedEntries[2].startTime, parsed.entries[2].startTime);
    // Verify unclosed <i> on entry #1 was automatically repaired to <i>...</i>
    assert.equal(stripBidiControlChars(repairedEntries[0].translatedText!), '<i>[صوت رعد في الأفق]</i>');
    // Verify entry #9 bold tag <b>...</b> was preserved
    assert.ok(repairedEntries[8].translatedText?.startsWith('<b>'));
    assert.ok(repairedEntries[8].translatedText?.endsWith('</b>'));
  });

  it('Test 5: Arabic Support — Punctuation normalization, RTL BiDi anchoring, dialect rules, and UTF-8 BOM export', () => {
    assert.equal(isRtlLanguage('ar'), true);
    assert.equal(isRtlLanguage('en'), false);
    assert.ok(SUPPORTED_LANGUAGES.length >= 50);
    assert.ok(ARABIC_DIALECTS.some((d) => d.id === 'msa'));
    assert.ok(ARABIC_DIALECTS.some((d) => d.id === 'moroccan'));
    assert.ok(ARABIC_DIALECTS.some((d) => d.id === 'egyptian'));
    assert.ok(ARABIC_DIALECTS.some((d) => d.id === 'levantine'));
    assert.ok(ARABIC_DIALECTS.some((d) => d.id === 'gulf'));
    assert.equal(getArabicDialectOption(undefined).id, 'msa');

    // Test Arabic punctuation normalizer + RTL BiDi fix with mixed tags
    const rawArabic = '<i>هل أنت متأكد من ذلك?, نعم; بالتأكيد!</i>';
    const normalized = normalizeArabicSubtitleText(rawArabic, '<i>Are you sure?, Yes; certainly!</i>');
    assert.equal(stripBidiControlChars(normalized), '<i>هل أنت متأكد من ذلك؟، نعم؛ بالتأكيد!</i>');
    assert.ok(normalized.includes('\u200F'));

    // Test trailing ellipsis BiDi anchoring (e.g. "كل شيء يعتمد على السرعة...")
    const ellipsisLine = applyArabicRtlBidiFix('كل شيء يعتمد على السرعة...');
    assert.ok(ellipsisLine.startsWith('\u200Fكل'));
    assert.ok(ellipsisLine.endsWith('\u200F...\u200F'));

    // Test language auto-detection for Arabic & English
    assert.equal(detectLanguageFromText('لم أتوقع أنك ستعود إلى القاهرة').code, 'ar');
    assert.equal(detectLanguageFromText('I never thought you would come back to Cairo').code, 'en');

    // Test UTF-8 with BOM export
    const parsed = parseSrtContent(SAMPLE_SUBTITLE_FILES[1].content);
    parsed.entries[0].translatedText = 'لم أتوقع أنك ستعود.';
    const exportedWithBom = formatSrtContent(parsed.entries, { useBom: true });
    assert.equal(exportedWithBom.charCodeAt(0), 0xfeff);
  });

  it('Test 6: Manual Editing & Single-Entry Contextual Regeneration', async () => {
    const parsed = parseSrtContent(SAMPLE_SUBTITLE_FILES[1].content, 'edit.srt');
    const jobId = `test_edit_${Date.now()}`;
    const job: TranslationJob = {
      id: jobId,
      fileName: 'edit.srt',
      fileSize: 250,
      format: 'srt',
      sourceLanguage: 'en',
      detectedSourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      stage: 'parsing',
      progressPercent: 5,
      translatedCount: 0,
      totalEntries: parsed.entries.length,
      currentBatch: 0,
      totalBatches: 1,
      entries: parsed.entries,
      glossary: [],
      batches: [],
      logs: [],
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveJob(job);

    const adapter = new ContextualTestAIAdapter();
    await executeTranslationPipeline(jobId, adapter);

    // Manually edit entry #2
    const savedJob = getJob(jobId)!;
    const originalAiText = savedJob.entries[1].aiTranslatedText;
    savedJob.entries[1].translatedText = 'لم يكن أمامي أي سبيل آخر.';
    savedJob.entries[1].isEditedByUser = true;
    saveJob(savedJob);

    const exportedAfterEdit = formatSrtContent(getJob(jobId)!.entries);
    assert.ok(stripBidiControlChars(exportedAfterEdit).includes('لم يكن أمامي أي سبيل آخر.'));
    assert.equal(getJob(jobId)!.entries[1].aiTranslatedText, originalAiText);

    // Regenerate entry #1 using surrounding context while preserving entry #2's manual edit
    const regenResult = await regenerateSingleSubtitleEntry({
      jobId,
      sequence: 1,
      customInstruction: 'Add stronger dramatic emphasis',
      customAdapter: adapter,
    });

    assert.equal(
      stripBidiControlChars(regenResult.entry.translatedText!),
      'لم أتوقع قط أنك ستعود إلى هنا يا ماركوس.'
    );
    assert.ok(regenResult.alternatives.length >= 2);
    // Confirm manual edit on entry #2 was preserved!
    assert.equal(
      stripBidiControlChars(getJob(jobId)!.entries[1].translatedText!),
      'لم يكن أمامي أي سبيل آخر.'
    );

    deleteJob(jobId);
  });

  it('Test 7: Bilingual Interface Dictionaries (English LTR & Arabic RTL Parity)', () => {
    const enKeys = Object.keys(UI_TRANSLATIONS.en);
    const arKeys = Object.keys(UI_TRANSLATIONS.ar);
    assert.deepEqual(enKeys, arKeys);
    assert.equal(
      Object.keys(UI_TRANSLATIONS.en.progress.stages).length,
      Object.keys(UI_TRANSLATIONS.ar.progress.stages).length
    );
  });

  it('Test 8: Failure Handling — Invalid files, incomplete AI batch recovery, and interrupted job resumption without losing completed batches', async () => {
    // 8a. Reject invalid extensions, empty files, binary files, and timestamp-less text
    assert.equal(validateRawSrtInput('hello', 'video.mp4').valid, false);
    assert.equal(validateRawSrtInput('', 'empty.srt').valid, false);
    assert.equal(validateRawSrtInput('1\n00:00:01,000\u0000binary', 'corrupt.srt').valid, false);
    assert.equal(validateRawSrtInput('Just plain text without timestamps', 'notes.srt').valid, false);

    // 8b. Test mid-pipeline interruption on Batch 2 and seamless resumption without re-translating Batch 1
    const parsed = parseSrtContent(SAMPLE_SUBTITLE_FILES[0].content, 'recovery.srt');
    const jobId = `test_recovery_${Date.now()}`;
    const job: TranslationJob = {
      id: jobId,
      fileName: 'recovery.srt',
      fileSize: 500,
      format: 'srt',
      sourceLanguage: 'en',
      detectedSourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: { ...DEFAULT_PREFS, batchSize: 6, contextOverlapSize: 2 },
      stage: 'parsing',
      progressPercent: 5,
      translatedCount: 0,
      totalEntries: parsed.entries.length,
      currentBatch: 0,
      totalBatches: 0,
      entries: parsed.entries,
      glossary: [],
      batches: [],
      logs: [],
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveJob(job);

    const failingAdapter = new ContextualTestAIAdapter();
    // Fail on Batch 2 while also omitting sequence #1 on Batch 1 to test automatic omitted-entry recovery
    failingAdapter.omitFirstSequenceOnce = true;
    failingAdapter.failOnBatchCallNumber = 3; // Call 1 = Batch 1, Call 2 = Recovery of seq #1 in Batch 1, Call 3 = Batch 2 (throws!)

    await assert.rejects(
      () => executeTranslationPipeline(jobId, failingAdapter),
      /Simulated temporary network interruption/
    );

    const interruptedJob = getJob(jobId)!;
    assert.equal(interruptedJob.stage, 'failed');
    // Batch 1 (first 6 entries, including recovered entry #1) MUST be completed and saved on disk!
    assert.equal(interruptedJob.batches[0].status, 'completed');
    assert.equal(interruptedJob.translatedCount, 6);

    // Now resume the job with a healthy adapter and confirm Batch 1 is NOT re-translated
    const resumeAdapter = new ContextualTestAIAdapter();
    const resumedJob = await executeTranslationPipeline(jobId, resumeAdapter);

    assert.equal(resumedJob.stage, 'completed');
    assert.equal(resumedJob.translatedCount, 12);
    // Resume adapter should have been called ONLY for Batch 2 (1 batch call, 0 context analysis calls!)
    assert.equal(resumeAdapter.analysisPromptsReceived.length, 0);
    assert.equal(resumeAdapter.batchPromptsReceived.length, 1);

    deleteJob(jobId);
  });

  it('Test 9: Second-Pass AI Proofreading — Detects and fixes leftover English words, spelling mistakes, and calques safely', async () => {
    const sampleSrt = `1
00:00:01,000 --> 00:00:03,000
<i>We must escape the Syndicate quickly!</i>

2
00:00:04,000 --> 00:00:06,500
Everything will take place tomorrow, God willing.

3
00:00:07,000 --> 00:00:09,000
Wait for me at the gate.
`;
    const parsed = parseSrtContent(sampleSrt, 'proofread_test.srt');
    // Simulate a first-pass translation that left English words ("Syndicate", "quickly") and a spelling/calque error ("يأخذ مكان", "انشاء الله")
    parsed.entries[0].translatedText = '<i>علينا الهروب من Syndicate quickly!</i>';
    parsed.entries[0].aiTranslatedText = parsed.entries[0].translatedText;
    parsed.entries[1].translatedText = 'كل شيء سوف يأخذ مكان غداً انشاء الله.';
    parsed.entries[1].aiTranslatedText = parsed.entries[1].translatedText;
    parsed.entries[2].translatedText = 'انتظرني عند البوابة.';
    parsed.entries[2].aiTranslatedText = parsed.entries[2].translatedText;

    // 1. Verify smart detector finds entries #1 and #2 (while ignoring valid <i> tags and leaving clean entry #3 alone)
    const detected = detectEntriesNeedingProofread(parsed.entries, 'ar');
    assert.deepEqual(detected.sequences, [1, 2]);

    const jobId = `test_proofread_${Date.now()}`;
    const job: TranslationJob = {
      id: jobId,
      fileName: 'proofread_test.srt',
      fileSize: sampleSrt.length,
      format: 'srt',
      sourceLanguage: 'en',
      detectedSourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      stage: 'completed',
      progressPercent: 100,
      translatedCount: 3,
      totalEntries: 3,
      currentBatch: 1,
      totalBatches: 1,
      entries: parsed.entries,
      glossary: [],
      batches: [],
      logs: [],
      warnings: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    saveJob(job);

    const adapter = new ContextualTestAIAdapter();
    const result = await proofreadSubtitleJob({
      jobId,
      scope: 'smart',
      customAdapter: adapter,
    });

    assert.equal(result.summary.reviewedCount, 2);
    assert.equal(result.summary.correctedCount, 2);
    assert.equal(result.summary.remainingEnglishCount, 0);

    const updatedEntries = result.job.entries;
    assert.equal(
      stripBidiControlChars(updatedEntries[0].translatedText!),
      '<i>علينا الهروب من النقابة بسرعة!</i>'
    );
    assert.equal(
      stripBidiControlChars(updatedEntries[1].translatedText!),
      'كل شيء سوف يحدث غداً إن شاء الله.'
    );
    assert.equal(
      stripBidiControlChars(updatedEntries[2].translatedText!),
      'انتظرني عند البوابة.'
    );

    deleteJob(jobId);
  });

  it('Test 10: Client BYOK Configuration & DeepSeek Adapter Isolation', () => {
    // 1. Adapter creation from transient user config
    const adapter = createAdapterFromUserConfig({
      provider: 'deepseek',
      model: 'deepseek-flash',
      apiKey: 'sk-test-deepseek-12345678',
    });

    assert.equal(adapter.provider, 'deepseek');
    assert.equal(adapter.model, 'deepseek-flash');
    assert.equal(adapter.isConfigured(), true);

    // 2. Key masking
    assert.equal(maskApiKey('sk-test-deepseek-12345678'), 'sk-t...5678');
    assert.equal(maskApiKey('short'), '****');

    // 3. User config merge with server state
    const mergedState = applyUserConfigToAIState(null, {
      provider: 'deepseek',
      model: 'deepseek-flash',
      apiKeys: { deepseek: 'sk-test-deepseek-12345678' },
    });

    assert.equal(mergedState.provider, 'deepseek');
    assert.equal(mergedState.model, 'deepseek-flash');
    assert.equal(mergedState.isConfigured, true);
    assert.equal(mergedState.configuredSource, 'client-browser');
    assert.equal(mergedState.maskedKey, 'sk-t...5678');
  });

  it('Test 11: Subtitle Sync & Release Converter — offset, FPS drift, anchors, reference copy, text untouched', () => {
    const srt =
      '1\n00:01:00,000 --> 00:01:02,000\n<i>Hello?</i>\n\n2\n00:30:00,000 --> 00:30:03,500\nمرحباً\n\n3\n01:40:00,000 --> 01:40:02,000\n- Bye.\n- See you.\n';
    const parsed = parseTimedSubtitle('\uFEFF' + srt.replace(/\n/g, '\r\n'));
    assert.equal(parsed.format, 'srt');
    assert.equal(parsed.cues.length, 3);
    assert.equal(parsed.cues[0].startMs, 60_000);
    assert.equal(parsed.cues[2].text, '- Bye.\n- See you.');

    // Constant offset (+2.5s)
    const shifted = applyLinearTransform(parsed.cues, { scale: 1, offsetMs: 2500 });
    assert.equal(shifted.cues[0].startMs, 62_500);
    assert.equal(shifted.cues[1].endMs, 1_803_500 + 2500);

    // FPS conversion 23.976 -> 25 shrinks timestamps
    const fps = applyLinearTransform(parsed.cues, { scale: fpsConversionScale(23.976, 25), offsetMs: 0 });
    assert.equal(fps.cues[2].startMs, Math.round(6_000_000 * (23.976 / 25)));

    // Two-anchor sync recovers both offset and drift exactly
    const t = transformFromAnchors(
      { subtitleMs: 60_000, videoMs: 60_000 * 0.95904 + 4000 },
      { subtitleMs: 6_000_000, videoMs: 6_000_000 * 0.95904 + 4000 }
    );
    assert.ok(Math.abs(t.scale - 0.95904) < 1e-9);
    assert.ok(Math.abs(t.offsetMs - 4000) < 1e-6);

    // Single anchor = pure offset
    assert.deepEqual(transformFromAnchors({ subtitleMs: 60_000, videoMs: 58_000 }), {
      scale: 1,
      offsetMs: -2000,
    });

    // Negative shifts are clamped and counted
    const clamped = applyLinearTransform(parsed.cues, { scale: 1, offsetMs: -61_000 });
    assert.equal(clamped.cues[0].startMs, 0);
    assert.equal(clamped.cues[0].endMs, 1000);
    assert.equal(clamped.clampedCount, 1);

    // Flexible time input
    assert.equal(parseFlexibleTimeToMs('74.5'), 74_500);
    assert.equal(parseFlexibleTimeToMs('1:14'), 74_000);
    assert.equal(parseFlexibleTimeToMs('00:01:14,500'), 74_500);
    assert.equal(parseFlexibleTimeToMs('abc'), null);

    // Reference sync: equal counts copy timings exactly, text untouched
    const ref = parseTimedSubtitle(srt.replace('00:01:00,000', '00:01:05,250'));
    const copied = syncFromReference(parsed.cues, ref.cues);
    assert.equal(copied.method, 'exact_copy');
    assert.equal(copied.cues[0].startMs, 65_250);
    assert.equal(copied.cues[1].text, 'مرحباً');

    // Serialization produces valid SRT / VTT and round-trips
    const out = serializeTimedSubtitle(shifted.cues, 'srt');
    assert.ok(out.startsWith('1\n00:01:02,500 --> 00:01:04,500\n<i>Hello?</i>'));
    const vtt = serializeTimedSubtitle(shifted.cues, 'vtt');
    assert.ok(vtt.startsWith('WEBVTT\n\n00:01:02.500 --> 00:01:04.500'));
    const roundTrip = parseTimedSubtitle(vtt);
    assert.equal(roundTrip.format, 'vtt');
    assert.equal(roundTrip.cues.length, 3);
    assert.equal(roundTrip.cues[1].text, 'مرحباً');
  });

  it('Test 12: Security — SSRF URL restriction, DeepSeek host check, and BYOK server isolation', () => {
    // 1. Valid HTTPS custom endpoint normalizes trailing slashes
    assert.equal(
      validateCustomBaseUrl('https://openrouter.ai/api/v1/'),
      'https://openrouter.ai/api/v1'
    );

    // 2. Reject insecure schemes, credentials, internal names, private & metadata IPs
    const blockedUrls = [
      '',
      'not-a-url',
      'http://openrouter.ai/api/v1',
      'file:///etc/passwd',
      'https://user:pass@api.openai.com/v1',
      'https://api.openai.com/v1#frag',
      'https://api.openai.com/v1?x=1',
      'https://169.254.169.254/latest/meta-data',
      'http://169.254.169.254/latest/meta-data',
      'https://metadata.google.internal/computeMetadata/v1',
      'https://10.0.0.1/v1',
      'https://172.16.0.10/v1',
      'https://192.168.1.50/v1',
      'https://127.0.0.1:8080/v1',
      'https://localhost:11434/v1',
      'http://localhost:11434/v1',
      'https://[::1]:11434/v1',
      'https://[fd00:ec2::254]/v1',
      'https://[::ffff:127.0.0.1]/v1',
      'https://redis/v1',
    ];
    for (const candidate of blockedUrls) {
      assert.throws(() => validateCustomBaseUrl(candidate, { allowLocalLoopback: false }), candidate);
    }

    // 3. Explicit local loopback opt-in allows localhost/127.0.0.1 ONLY, while still blocking metadata/LAN IPs
    assert.equal(
      validateCustomBaseUrl('http://localhost:11434/v1/', { allowLocalLoopback: true }),
      'http://localhost:11434/v1'
    );
    assert.throws(() =>
      validateCustomBaseUrl('https://169.254.169.254/v1', { allowLocalLoopback: true })
    );
    assert.throws(() =>
      validateCustomBaseUrl('https://10.0.0.1/v1', { allowLocalLoopback: true })
    );
    assert.equal(isPermittedLocalLoopbackBaseUrl('https://evil.com/localhost', true), false);
    assert.equal(isPermittedLocalLoopbackBaseUrl('http://127.0.0.1:11434/v1', true), true);

    // 4. DeepSeek URL bypass via query string is rejected
    assert.equal(resolveSafeDeepSeekBaseUrl('https://evil.com/?deepseek'), 'https://api.deepseek.com');
    assert.equal(resolveSafeDeepSeekBaseUrl('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1');

    // 5. Adapter creation and route resolver block unsafe custom URLs even when apiKey is empty
    assert.throws(() =>
      createAdapterFromUserConfig({
        provider: 'custom',
        apiKey: 'sk-test',
        customBaseUrl: 'https://169.254.169.254/v1',
      })
    );
    assert.throws(() =>
      resolveRequestAIAdapter({
        provider: 'custom',
        customBaseUrl: 'https://10.0.0.2/v1',
      })
    );

    // 6. Server BYOK isolation: no POST handler on /api/config and no saveRuntimeAIConfig persistence
    const configRouteSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', 'api', 'config', 'route.ts'),
      'utf8'
    );
    assert.equal(/export\s+(?:async\s+)?function\s+POST\b/.test(configRouteSrc), false);
    assert.equal('saveRuntimeAIConfig' in providersModule, false);
    assert.notEqual(getPublicAIConfigState().configuredSource, 'runtime');

    // 7. Clearing browser key does not preserve stale client-browser configured state
    const previousClientMerged = applyUserConfigToAIState(null, {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      apiKeys: { gemini: 'AIzaTestKey123456' },
    });
    assert.equal(previousClientMerged.isConfigured, true);

    const clearedClientMerged = applyUserConfigToAIState(previousClientMerged, {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      apiKeys: {},
    });
    assert.equal(clearedClientMerged.isConfigured, false);
    assert.equal(clearedClientMerged.configuredSource, 'none');
    assert.equal(clearedClientMerged.maskedKey, undefined);
  });

  it('Test 13: Phase 2 Fixes — Windows-1256 upload decoding and Unicode/global glossary QA repair', () => {
    // 1. UTF-8 and Windows-1256 SRT byte decoding
    const utf8Bytes = new TextEncoder().encode('1\r\n00:00:01,000 --> 00:00:03,000\r\nأهلا بك\r\n');
    assert.ok(decodeSubtitleBytes(utf8Bytes.buffer).includes('أهلا بك'));

    // "مرحبا" in Windows-1256 (0xE3 0xD1 0xCD 0xC8 0xC7) - invalid UTF-8 triggers Windows-1256 fallback
    const win1256Prefix = new TextEncoder().encode('1\r\n00:00:01,000 --> 00:00:03,000\r\n');
    const win1256ArabicWord = new Uint8Array([0xe3, 0xd1, 0xcd, 0xc8, 0xc7]);
    const win1256Combined = new Uint8Array(win1256Prefix.length + win1256ArabicWord.length);
    win1256Combined.set(win1256Prefix, 0);
    win1256Combined.set(win1256ArabicWord, win1256Prefix.length);

    const decodedWin1256 = decodeSubtitleBytes(win1256Combined.buffer);
    assert.ok(decodedWin1256.includes('مرحبا'));
    const parsedWin1256 = parseSrtContent(decodedWin1256);
    assert.equal(parsedWin1256.entries.length, 1);
    assert.equal(parsedWin1256.entries[0]?.originalText, 'مرحبا');

    // 2. Glossary validation: multiple occurrences, non-Latin Unicode boundaries, punctuation-ending terms, literal '$'
    const parsedBaseline = parseSrtContent(
      '1\r\n00:00:01,000 --> 00:00:04,000\r\nJohn told Johnson about Dr. Strange at the café for PRICE.\r\n'
    );
    const originalEntries = parsedBaseline.entries;

    const corruptedTranslatedEntries = [
      {
        ...originalEntries[0]!,
        startTime: '99:99:99,000',
        endTime: '99:99:99,999',
        rawTimestampLine: '99:99:99,000 --> 99:99:99,999',
        translatedText: 'أخبر John المدعو Johnson عن Dr. Strange في café بسعر PRICE أو John.',
      },
    ];

    const qaResult = validateAndRepairTranslations({
      originalEntries,
      translatedEntries: corruptedTranslatedEntries,
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      glossary: [
        { id: 'g-john', sourceTerm: 'John', targetTerm: 'جون', category: 'character' },
        { id: 'g-dr', sourceTerm: 'Dr.', targetTerm: 'د.', category: 'terminology' },
        { id: 'g-cafe', sourceTerm: 'café', targetTerm: 'المقهى', category: 'terminology' },
        { id: 'g-price', sourceTerm: 'PRICE', targetTerm: '$100', category: 'terminology' },
      ],
    });

    const repaired = qaResult.repairedEntries[0];
    assert.ok(repaired);
    // Genuine timestamp baseline from originalEntries must be restored
    assert.equal(repaired.startTime, '00:00:01,000');
    assert.equal(repaired.endTime, '00:00:04,000');
    assert.ok(qaResult.report.issues.some((i) => i.type === 'timestamp_modified'));

    const repairedText = repaired.translatedText || '';
    // Both occurrences of John replaced, without corrupting Johnson
    assert.equal(repairedText.includes('Johnson'), true);
    assert.equal((repairedText.match(/جون/g) || []).length, 2);
    assert.equal(/\bJohn\b/.test(repairedText), false);
    // Punctuation-ending term ("Dr.") and Unicode-ending term ("café") replaced
    assert.equal(repairedText.includes('د.'), true);
    assert.equal(repairedText.includes('المقهى'), true);
    // '$' replacement pattern is treated literally
    assert.equal(repairedText.includes('$100'), true);
  });

  it('Test 14: Phase 3 Improvements — shared models, validation i18n parity, general proofread heuristics, and IndexedDB persistence', async () => {
    // 1. Single shared source of truth for provider models across server & client modules
    assert.deepEqual(providersModule.DEFAULT_MODELS, SHARED_DEFAULT_MODELS);
    const clientState = applyUserConfigToAIState(null, null);
    assert.deepEqual(clientState.availableModels, SHARED_DEFAULT_MODELS);

    // 2. Extended bilingual dictionary parity
    assert.deepEqual(
      Object.keys(UI_TRANSLATIONS.en.actions),
      Object.keys(UI_TRANSLATIONS.ar.actions)
    );
    assert.deepEqual(
      Object.keys(UI_TRANSLATIONS.en.upload),
      Object.keys(UI_TRANSLATIONS.ar.upload)
    );
    assert.deepEqual(
      Object.keys(UI_TRANSLATIONS.en.workspace.validation),
      Object.keys(UI_TRANSLATIONS.ar.workspace.validation)
    );

    // 3. Generic proofread heuristics without film-specific false positives
    const proofreadInput = parseSrtContent(
      [
        '1\n00:00:01,000 --> 00:00:03,000\nHello (friend)\n',
        '2\n00:00:04,000 --> 00:00:06,000\n- Are you ready?\n- Yes, I am.\n',
        '3\n00:00:07,000 --> 00:00:09,000\nMy friend stayed very casual today.\n',
      ].join('\n')
    ).entries;
    proofreadInput[0]!.translatedText = 'مرحباً (يا صديقي'; // Unbalanced bracket
    proofreadInput[1]!.translatedText = 'هل أنت مستعد نعم أنا كذلك'; // Collapsed dual-speaker turns
    proofreadInput[2]!.translatedText = 'بقي صديقي هادئاً جداً اليوم.'; // Valid line with innocent English word "casual"

    const proofreadScan = detectEntriesNeedingProofread(proofreadInput, 'ar');
    assert.deepEqual(proofreadScan.sequences, [1, 2]);
    assert.equal(proofreadScan.sequences.includes(3), false);

    // 4. IndexedDB persistence, localStorage mirror cap, reload hydration, and delete persistence
    const backingIdb = new Map<string, TranslationJob>();
    const lsMap = new Map<string, string>();
    const mockLocalStorage = {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, v);
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
    };

    const makeIdbRequest = <T>(run: () => T) => {
      const req: {
        result: T | undefined;
        error: null;
        onsuccess: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
      } = { result: undefined, error: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.result = run();
        req.onsuccess?.(new Event('success'));
      });
      return req;
    };

    const mockIndexedDb = {
      open: () => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({}),
          onversionchange: null,
          close: () => {},
          transaction: () => {
            const tx: {
              oncomplete: ((ev: Event) => void) | null;
              onabort: ((ev: Event) => void) | null;
              onerror: ((ev: Event) => void) | null;
              error: null;
              objectStore: () => unknown;
            } = {
              oncomplete: null,
              onabort: null,
              onerror: null,
              error: null,
              objectStore: () => ({
                put: (item: TranslationJob) => {
                  backingIdb.set(item.id, item);
                  return makeIdbRequest(() => item.id);
                },
                delete: (id: string) => {
                  backingIdb.delete(id);
                  return makeIdbRequest(() => undefined);
                },
                getAll: () => makeIdbRequest(() => Array.from(backingIdb.values())),
              }),
            };
            queueMicrotask(() => {
              tx.oncomplete?.(new Event('complete'));
            });
            return tx;
          },
        };
        const openReq: {
          result: typeof db;
          error: null;
          onupgradeneeded: ((ev: Event) => void) | null;
          onsuccess: ((ev: Event) => void) | null;
          onerror: ((ev: Event) => void) | null;
        } = {
          result: db,
          error: null,
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
        };
        queueMicrotask(() => {
          openReq.onsuccess?.(new Event('success'));
        });
        return openReq;
      },
    };

    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevLs = (globalThis as { localStorage?: unknown }).localStorage;
    const prevIdb = (globalThis as { indexedDB?: unknown }).indexedDB;

    try {
      resetClientJobStoreForTesting();
      (globalThis as { window?: unknown }).window = globalThis;
      (globalThis as { localStorage?: unknown }).localStorage = mockLocalStorage;
      (globalThis as { indexedDB?: unknown }).indexedDB = mockIndexedDb;

      for (let i = 1; i <= 5; i++) {
        saveClientJob({
          id: `idb_job_${i}`,
          fileName: `movie_${i}.srt`,
          fileSize: 1024,
          format: 'srt',
          sourceLanguage: 'en',
          detectedSourceLanguage: 'en',
          targetLanguage: 'ar',
          arabicDialect: 'msa',
          preferences: DEFAULT_PREFS,
          stage: 'completed',
          progressPercent: 100,
          translatedCount: 1,
          totalEntries: 1,
          currentBatch: 1,
          totalBatches: 1,
          entries: parseSrtContent('1\n00:00:01,000 --> 00:00:02,000\nHi\n').entries,
          glossary: [],
          batches: [],
          logs: [],
          warnings: [],
          createdAt: new Date(1000 * i).toISOString(),
          updatedAt: new Date(1000 * i).toISOString(),
        });
      }
      await flushClientJobPersistence();

      // IndexedDB holds all 5 jobs, while localStorage mirror stays capped <= 3
      assert.equal(backingIdb.size, 5);
      const rawMirror = JSON.parse(lsMap.get('subtitle_studio_client_jobs_v1') || '{}');
      assert.ok(Object.keys(rawMirror).length <= 3);

      // Delete job 2 and confirm removal propagates to IndexedDB
      deleteClientJob('idb_job_2');
      await flushClientJobPersistence();
      assert.equal(backingIdb.has('idb_job_2'), false);

      // Simulate cold browser reload from IndexedDB
      resetClientJobStoreForTesting();
      await hydrateClientJobsFromIndexedDB();
      const restoredSummaries = listClientJobSummaries();
      assert.equal(restoredSummaries.length, 4);
      assert.ok(getClientJob('idb_job_1'));
      assert.equal(getClientJob('idb_job_2'), null);
    } finally {
      resetClientJobStoreForTesting();
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
      if (prevLs === undefined) {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      } else {
        (globalThis as { localStorage?: unknown }).localStorage = prevLs;
      }
      if (prevIdb === undefined) {
        delete (globalThis as { indexedDB?: unknown }).indexedDB;
      } else {
        (globalThis as { indexedDB?: unknown }).indexedDB = prevIdb;
      }
    }
  });

  it('Test 15: Prompts stay film-agnostic while enforcing cross-cue, lyric, and Unicode Arabic QA rules', () => {
    const sampleEntries = parseSrtContent(`1
00:00:01,000 --> 00:00:03,000
♪ Heaven knows what you mean

2
00:00:03,200 --> 00:00:05,000
Seems impossible to face ♪
`).entries;
    sampleEntries[0].translatedText = '♪ يعلم الله ما تعنيه';
    sampleEntries[1].translatedText = 'يبدو من المستحيل مواجهته ♪';

    const arabicPrompt = buildArabicLinguisticInstructions('msa', DEFAULT_PREFS);
    const analysisPrompt = buildAnalysisSystemPrompt({
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
    }).systemPrompt;
    const batchPrompt = buildBatchTranslationPrompts({
      batchEntries: [sampleEntries[0]],
      precedingEntries: [],
      followingEntries: [sampleEntries[1]],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
    }).systemPrompt;
    const regenPrompt = buildSingleEntryRegeneratePrompts({
      targetEntry: sampleEntries[0],
      surroundingBefore: [],
      surroundingAfter: [sampleEntries[1]],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
    }).systemPrompt;
    const proofreadPrompt = buildProofreadBatchPrompts({
      targetEntries: [sampleEntries[0]],
      allEntriesMap: new Map(sampleEntries.map((entry) => [entry.sequence, entry])),
      reasonsBySequence: {},
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
    }).systemPrompt;

    for (const promptText of [arabicPrompt, analysisPrompt, batchPrompt, regenPrompt, proofreadPrompt]) {
      assert.equal(/Nikki|Freaky|trivia|butter makes up/i.test(promptText), false);
    }

    assert.ok(arabicPrompt.includes('CROSS-CUE SPLIT SENTENCES'));
    assert.ok(arabicPrompt.includes('SONG LYRICS'));
    assert.ok(arabicPrompt.includes('يا هذا'));
    assert.ok(arabicPrompt.includes('تمحو / يمحو'));
    assert.ok(batchPrompt.includes('CROSS-CUE SENTENCE CONTINUATION'));
    assert.ok(batchPrompt.includes('SONG LYRICS & REFRAINS'));
    assert.ok(regenPrompt.includes('Cross-Cue Continuity & Lyrics'));
    assert.ok(analysisPrompt.includes('SONG LYRICS, REFRAINS & CROSS-CUE CLAUSES'));
    assert.ok(proofreadPrompt.includes('RECONSTRUCT CROSS-CUE SPLIT SENTENCES'));
    assert.ok(proofreadPrompt.includes('تمحو / يمحو'));

    const auditEntries = parseSrtContent(`1
00:00:01,000 --> 00:00:02,000
Listen man, stop.

2
00:00:02,500 --> 00:00:04,000
Watch it fade the moon away

3
00:00:04,500 --> 00:00:06,000
Heaven knows I tried

4
00:00:06,500 --> 00:00:08,000
You will never love me again

5
00:00:08,500 --> 00:00:10,000
We stood here

6
00:00:10,500 --> 00:00:12,000
♪ Heaven knows I tried ♪

7
00:00:12,500 --> 00:00:14,000
Watch it fade the moon away
`).entries;

    auditEntries[0].translatedText = 'توقف يا هذا.';
    auditEntries[1].translatedText = 'ونراها تمحي ضوء القمر بعيداً';
    auditEntries[2].translatedText = 'السماء تعلم أنني حاولت';
    auditEntries[3].translatedText = 'فلن تحبني أبداً';
    auditEntries[4].translatedText = 'وقفنا في في هذا المكان';
    auditEntries[5].translatedText = '♪ يعلم الله أنني حاولت، لن أعود مجدداً يا رجل ♪';
    auditEntries[6].translatedText = 'ونشاهدها تمحو ضوء القمر بعيداً';

    const detected = detectEntriesNeedingProofread(auditEntries, 'ar');
    assert.deepEqual(detected.sequences, [1, 2, 3, 4, 5]);
    assert.equal(detected.reasonsBySequence[6], undefined);
    assert.equal(detected.reasonsBySequence[7], undefined);
  });

  it('Test 16: YouTube Movie Sync — URL extraction, multi-format transcript parsing, credit filtering, and cadence alignment', () => {
    // 1. Extract validated 11-char YouTube Video IDs across URL formats
    assert.equal(extractYouTubeVideoId('https://youtu.be/GPSb--NaEUE'), 'GPSb--NaEUE');
    assert.equal(
      extractYouTubeVideoId('https://www.youtube.com/watch?v=GPSb--NaEUE&t=45s'),
      'GPSb--NaEUE'
    );
    assert.equal(
      extractYouTubeVideoId('https://m.youtube.com/embed/GPSb--NaEUE?autoplay=1'),
      'GPSb--NaEUE'
    );
    assert.equal(
      extractYouTubeVideoId('https://www.youtube.com/shorts/GPSb--NaEUE'),
      'GPSb--NaEUE'
    );
    assert.equal(extractYouTubeVideoId('GPSb--NaEUE'), 'GPSb--NaEUE');
    assert.equal(extractYouTubeVideoId('https://evil.com/watch?v=GPSb--NaEUE'), null);
    assert.equal(extractYouTubeVideoId('not-a-valid-id'), null);

    // 2. Filter non-dialogue cues (translator credits, watermarks, [Music], ♪)
    assert.equal(isLikelyNonDialogueCue('ترجمة وإعداد: فريق السينما'), true);
    assert.equal(isLikelyNonDialogueCue('Subtitles by OpenSubtitles.org'), true);
    assert.equal(isLikelyNonDialogueCue('[Music]'), true);
    assert.equal(isLikelyNonDialogueCue('♪ Let it go ♪'), true);
    assert.equal(isLikelyNonDialogueCue('مرحباً، هل تسمعني بوضوح؟'), false);

    const movieWithCredits = parseTimedSubtitle(`1
00:00:02,000 --> 00:00:06,000
ترجمة وإعداد: فلان

2
00:00:08,000 --> 00:00:11,000
[Music]

3
00:00:20,000 --> 00:00:23,000
أين كنت طوال هذا الوقت؟

4
00:15:00,000 --> 00:15:03,000
علينا الخروج من هنا فوراً.

5
00:29:40,000 --> 00:29:43,000
لقد انتهى كل شيء الآن.

6
00:29:55,000 --> 00:29:59,000
Synced by www.subscene.com
`).cues;

    const bounds = findRecommendedAnchorIndices(movieWithCredits);
    assert.equal(bounds.firstIdx, 2); // cue #3 (first real dialogue)
    assert.equal(bounds.lastIdx, 4); // cue #5 (last real dialogue)

    // 3. Active cue lookup for live video overlay
    const activeAt21s = findActiveCuesAtTime(movieWithCredits, 21_500);
    assert.equal(activeAt21s.length, 1);
    assert.equal(activeAt21s[0].index, 3);

    // 4. Parse YouTube JSON3, TimedText XML, and copy-pasted YouTube Transcript
    const json3Sample = JSON.stringify({
      events: [
        { tStartMs: 4000, dDurationMs: 3500, segs: [{ utf8: 'We&#39;re running' }] },
        { tStartMs: 5200, dDurationMs: 2000, segs: [{ utf8: 'out of time.' }] },
        { tStartMs: 9000, dDurationMs: 2500, segs: [{ utf8: 'Stay close to me!' }] },
      ],
    });
    const parsedJson3 = parseYouTubeTranscriptPayload(json3Sample);
    assert.equal(parsedJson3.length, 2);
    assert.equal(parsedJson3[0].text, "We're running out of time.");
    assert.equal(parsedJson3[0].startMs, 4000);
    assert.ok(parsedJson3[0].endMs <= parsedJson3[1].startMs);

    const xmlSample =
      '<transcript><text start="10.5" dur="2.0">First XML line.</text><text start="14.0" dur="2.5">Second XML line.</text></transcript>';
    const parsedXml = parseYouTubeTranscriptPayload(xmlSample);
    assert.equal(parsedXml.length, 2);
    assert.equal(parsedXml[0].startMs, 10_500);
    assert.equal(parsedXml[1].startMs, 14_000);

    const pastedSample = `0:12
Welcome to the station.
0:17
Show me your ticket please.`;
    const parsedPasted = parseYouTubeTranscriptPayload(pastedSample);
    assert.equal(parsedPasted.length, 2);
    assert.equal(parsedPasted[0].startMs, 12_000);
    assert.equal(parsedPasted[1].startMs, 17_000);

    // 5. Reference sync ignores credit lines and recovers exact +12,000ms YouTube offset
    const ytRefCues = parseTimedSubtitle(`1
00:00:01,000 --> 00:00:04,000
[Music]

2
00:00:32,000 --> 00:00:35,000
Where have you been all this time?

3
00:08:10,000 --> 00:08:12,500
Wait a second.

4
00:15:12,000 --> 00:15:15,000
We need to get out of here right now.

5
00:29:52,000 --> 00:29:55,000
It is all over now.
`).cues;

    const aligned = syncFromReference(movieWithCredits, ytRefCues);
    // Cue #3 (index 2, originally 20,000ms) must align to 32,000ms (+12,000ms offset), unaffected by credit cues #1 and #6
    assert.equal(aligned.cues[2].startMs, 32_000);
    assert.equal(aligned.cues[4].startMs, 1_792_000);

    // 6. Speech-cadence correlation recovers exact +15,000ms offset even when YouTube has an extra spoken channel intro cue
    const baseTimes = [60, 75, 92, 110, 135, 160, 190, 225, 260, 300];
    const targetMovieCues = baseTimes.map((sec, idx) => ({
      index: idx + 1,
      startMs: sec * 1000,
      endMs: sec * 1000 + 2800,
      text: `سطر حواري رقم ${idx + 1}`,
    }));
    const ytWithChannelIntro = [
      {
        index: 1,
        startMs: 3000,
        endMs: 5500,
        text: 'Welcome back to our movie channel, subscribe now!',
      },
      ...baseTimes.map((sec, idx) => ({
        index: idx + 2,
        startMs: sec * 1000 + 15_000,
        endMs: sec * 1000 + 15_000 + 2800,
        text: `Dialogue line number ${idx + 1}`,
      })),
    ];

    const cadenceAligned = syncFromReference(targetMovieCues, ytWithChannelIntro);
    assert.equal(cadenceAligned.method, 'cadence_correlation');
    assert.ok(Math.abs((cadenceAligned.transform?.offsetMs ?? 0) - 15_000) <= 200);
    assert.ok(Math.abs(cadenceAligned.cues[0].startMs - 75_000) <= 200);
  });

  it('Test 17: Western numerals only (0-9), jussive defective-verb QA, and Netflix-style filler omission on export', () => {
    // 1. Eastern Arabic & Persian numerals always normalize to Western 0-9 while preserving formatting tags
    assert.equal(normalizeArabicDigitsToWestern('في ديسمبر ١٩٧٨ و۱۹۷۹ قتلت ٣٩'), 'في ديسمبر 1978 و1979 قتلت 39');
    const normalizedLine = normalizeArabicSubtitleText('<i>ديسمبر ١٩٧٨</i>', '<i>December 1978</i>');
    assert.equal(stripBidiControlChars(normalizedLine), '<i>ديسمبر 1978</i>');

    // 2. Standalone filler detection distinguishes empty hesitation cues from meaningful expressions
    assert.equal(isStandaloneFillerCandidate('Mm.'), true);
    assert.equal(isStandaloneFillerCandidate('Uh...'), true);
    assert.equal(isStandaloneFillerCandidate('<i>Hmm.</i>'), true);
    assert.equal(isStandaloneFillerCandidate('- Oh.\n- Hmm.'), true);
    assert.equal(isStandaloneFillerCandidate('Uh-oh!'), false);
    assert.equal(isStandaloneFillerCandidate('Oh, wait for me!'), false);
    assert.equal(isStandaloneFillerCandidate('Hello there.'), false);

    // 3. [OMIT] token succeeds strictly on standalone filler candidates and is rejected on real dialogue
    const omittedRes = resolveTranslatedEntryResult(OMITTED_SUBTITLE_TOKEN, 'Mm.', 'ar');
    assert.equal(omittedRes.isOmitted, true);
    assert.equal(omittedRes.translatedText, '');
    assert.equal(omittedRes.rejectedInvalidOmit, false);

    const illegalOmitRes = resolveTranslatedEntryResult(OMITTED_SUBTITLE_TOKEN, 'Where did she go?', 'ar');
    assert.equal(illegalOmitRes.isOmitted, false);
    assert.equal(illegalOmitRes.rejectedInvalidOmit, true);

    // 3b. Leaked "- [OMIT]" / inline [OMIT] sub-lines inside mixed two-speaker cues are stripped cleanly
    assert.equal(isOmittedSubtitleToken('[OMIT]'), true);
    assert.equal(isOmittedSubtitleToken('- [OMIT]\n- [OMIT]'), true);
    assert.equal(isOmittedSubtitleToken('- أنت رجل ظريف؟\n- [OMIT]'), false);

    assert.equal(
      stripInlineOmitMarkers('- أنت رجل ظريف، أتعلم ذلك؟\n- [OMIT]'),
      'أنت رجل ظريف، أتعلم ذلك؟'
    );
    assert.equal(
      stripInlineOmitMarkers('- [OMIT]\n- لا يحمل أي مال معه!'),
      'لا يحمل أي مال معه!'
    );
    assert.equal(
      stripInlineOmitMarkers('<i>- أيعجبكِ؟</i>\n<i>- [OMIT]</i>'),
      '<i>أيعجبكِ؟</i>'
    );
    assert.equal(
      stripInlineOmitMarkers('- مرحباً.\n- أهلاً.'),
      '- مرحباً.\n- أهلاً.'
    );
    assert.equal(
      stripBidiControlChars(
        normalizeArabicSubtitleText(
          '- أنت رجل ظريف، أتعلم ذلك؟\n- [OMIT]',
          "- You're a funny man, you know that?\n- (CHUCKLING)"
        )
      ),
      'أنت رجل ظريف، أتعلم ذلك؟'
    );
    assert.equal(
      resolveTranslatedEntryResult('- Wait.\n- [OMIT]', '- Wait.\n- (SIGHS)', 'en').translatedText,
      'Wait.'
    );

    const leakedOmitEntries = parseSrtContent(`1
00:00:01,000 --> 00:00:03,000
- You're a funny man, you know that?
- (CHUCKLING)

2
00:00:04,000 --> 00:00:06,000
- Uh...
- He's got no money!
`).entries;
    leakedOmitEntries[0].translatedText = '- أنت رجل ظريف، أتعلم ذلك؟\n- [OMIT]';
    leakedOmitEntries[1].translatedText = 'لا يحمل أي مال!';
    const omitScan = detectEntriesNeedingProofread(leakedOmitEntries, 'ar');
    assert.deepEqual(omitScan.sequences, [1]);
    assert.equal(omitScan.reasonsBySequence[2], undefined);

    // 4. Validator & SRT formatter keep validation 100% clean while omitting meaningless filler cues and renumbering 1..N
    const rawSrt = `1
00:00:01,000 --> 00:00:03,000
Wait a minute.

2
00:00:04,000 --> 00:00:05,000
Uh...

3
00:00:06,000 --> 00:00:08,000
December 1978.
`;
    const parsed = parseSrtContent(rawSrt, 'filler-omission.srt').entries;
    const translated = parsed.map((e) => ({ ...e }));
    translated[0].translatedText = 'انتظر دقيقة.';
    translated[1].translatedText = '';
    translated[1].aiTranslatedText = OMITTED_SUBTITLE_TOKEN;
    translated[1].isOmitted = true;
    translated[2].translatedText = 'ديسمبر ١٩٧٨.';

    const qa = validateAndRepairTranslations({
      originalEntries: parsed,
      translatedEntries: translated,
      glossary: [],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
    });

    assert.equal(qa.report.isFullyValidated, true);
    assert.equal(qa.report.emptyTranslationsCount, 0);
    assert.equal(qa.report.translatedEntryCount, 3);
    assert.equal(stripBidiControlChars(qa.repairedEntries[2].translatedText || ''), 'ديسمبر 1978.');

    const exported = formatSrtContent(qa.repairedEntries, { fallbackToOriginal: false });
    const reParsedExport = parseSrtContent(exported, 'exported.srt');
    assert.equal(reParsedExport.totalEntries, 2);
    assert.equal(reParsedExport.entries[0].sequence, 1);
    assert.equal(reParsedExport.entries[1].sequence, 2);
    assert.equal(reParsedExport.entries[1].startTime, '00:00:06,000');

    // 5. Proofread heuristics flag Eastern digits, jussive "لم تمضي", and phonetic filler transliterations without false positives
    const qaAudit = parseSrtContent(`1
00:00:01,000 --> 00:00:02,000
In December 1978.

2
00:00:03,000 --> 00:00:05,000
Ten minutes had not passed.

3
00:00:06,000 --> 00:00:08,000
Um, wait a second.

4
00:00:09,000 --> 00:00:11,000
Mm-hmm.

5
00:00:12,000 --> 00:00:14,000
She does not come here.

6
00:00:15,000 --> 00:00:17,000
Nations and high ambitions.
`).entries;

    qaAudit[0].translatedText = 'في ديسمبر ١٩٧٨.';
    qaAudit[1].translatedText = 'ولم تمضي عشر دقائق.';
    qaAudit[2].translatedText = 'أمم، انتظر لحظة.';
    qaAudit[3].translatedText = 'ممم-همم.';
    qaAudit[4].translatedText = 'هي لا تأتي إلى هنا.';
    qaAudit[5].translatedText = 'أمم الأرض وذوي همم عالية.';

    const detected = detectEntriesNeedingProofread(qaAudit, 'ar');
    assert.deepEqual(detected.sequences, [1, 2, 3, 4]);
    assert.equal(detected.reasonsBySequence[5], undefined);
    assert.equal(detected.reasonsBySequence[6], undefined);

    // 6. Prompt builders enforce Western numerals, jussive verbs, and [OMIT]
    const arabicInstructions = buildArabicLinguisticInstructions('msa', DEFAULT_PREFS);
    const proofreadPrompt = buildProofreadBatchPrompts({
      targetEntries: [qaAudit[0]],
      allEntriesMap: new Map(qaAudit.map((e) => [e.sequence, e])),
      reasonsBySequence: {},
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
    }).systemPrompt;

    assert.ok(arabicInstructions.includes('0–9'));
    assert.ok(arabicInstructions.includes('لم تمضِ'));
    assert.ok(arabicInstructions.includes(OMITTED_SUBTITLE_TOKEN));
    assert.ok(proofreadPrompt.includes('0–9'));
    assert.ok(proofreadPrompt.includes(OMITTED_SUBTITLE_TOKEN));
  });

  it('Test 18: Proofreader protects Stage-1 established gender, carries wider context, and persists speakerToAddressee', () => {
    const dialogueSrt = `1
00:00:01,000 --> 00:00:03,000
Edie, listen to me.

2
00:00:03,500 --> 00:00:05,000
I'm listening.

3
00:00:05,500 --> 00:00:07,000
You don't understand.

4
00:00:07,500 --> 00:00:09,000
Then explain it.

5
00:00:09,500 --> 00:00:11,000
Are you OK?

6
00:00:11,500 --> 00:00:13,000
I'm fine.
`;
    const entries = parseSrtContent(dialogueSrt, 'gender-lock.srt').entries;
    entries[0].translatedText = 'إيدي، اسمعيني.';
    entries[0].speakerToAddressee = 'Tom(M) -> Edie(F)';
    entries[1].translatedText = 'أنا أستمع.';
    entries[1].speakerToAddressee = 'Edie(F) -> Tom(M)';
    entries[2].translatedText = 'أنتِ لا تفهمين.';
    entries[2].speakerToAddressee = 'Tom(M) -> Edie(F)';
    entries[3].translatedText = 'إذاً اشرح الأمر.';
    entries[3].speakerToAddressee = 'Edie(F) -> Tom(M)';
    entries[4].translatedText = 'هل أنتِ بخير؟';
    entries[4].speakerToAddressee = 'Tom(M) -> Edie(F)';
    entries[5].translatedText = 'أنا بخير.';
    entries[5].speakerToAddressee = 'Edie(F) -> Tom(M)';

    // 1. Batch prompt passes persisted speakerToAddressee into preceding context
    const nextBatchPrompt = buildBatchTranslationPrompts({
      batchEntries: [entries[4]],
      precedingEntries: entries.slice(0, 4),
      followingEntries: [entries[5]],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
    });
    assert.ok(nextBatchPrompt.userPrompt.includes('[Tom(M) -> Edie(F)]'));

    // 2. Validator preserves speakerToAddressee without wiping it out
    const validated = validateAndRepairTranslations({
      originalEntries: entries,
      translatedEntries: entries,
      glossary: [],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
    });
    assert.equal(validated.repairedEntries[4].speakerToAddressee, 'Tom(M) -> Edie(F)');

    // 3. Proofreader prompt enforces Gender Lock, drops old gender-audit default trigger, and includes -4..+3 wider context
    const pr = buildProofreadBatchPrompts({
      targetEntries: [entries[4]],
      allEntriesMap: new Map(entries.map((e) => [e.sequence, e])),
      reasonsBySequence: {},
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
    });

    assert.ok(pr.systemPrompt.includes('PRESERVE ESTABLISHED SPEAKER & ADDRESSEE GENDER'));
    assert.equal(pr.userPrompt.includes('Audit speaker/addressee gender'), false);
    assert.ok(pr.userPrompt.includes('"establishedSpeakerToAddressee": "Tom(M) -> Edie(F)"'));
    // Entry #1 is 4 lines before Entry #5 — verify widened -4 context reaches back to "Edie, listen to me."
    assert.ok(pr.userPrompt.includes('Edie, listen to me.'));
  });

  it('Test 19: Missing API key messages avoid .env.local developer jargon and point to Settings / AI Studio', () => {
    const adapterMsg = new ConfigurableAIProviderAdapter({
      provider: 'gemini',
      apiKey: '',
    }).getMissingConfigMessage();

    assert.equal(adapterMsg.includes('.env.local'), false);
    assert.equal(adapterMsg.includes('GEMINI_API_KEY'), false);
    assert.ok(adapterMsg.includes('Missing API key'));
    assert.ok(adapterMsg.includes('aistudio.google.com'));

    const prevGeminiKey = process.env.GEMINI_API_KEY;
    const prevProvider = process.env.AI_PROVIDER;
    try {
      process.env.AI_PROVIDER = 'gemini';
      delete process.env.GEMINI_API_KEY;
      const publicState = getPublicAIConfigState();
      assert.equal(publicState.isConfigured, false);
      assert.ok(publicState.missingConfigMessage);
      assert.equal(publicState.missingConfigMessage.includes('.env.local'), false);
      assert.ok(publicState.missingConfigMessage.includes('API key'));
      assert.ok(publicState.missingConfigMessage.includes('aistudio.google.com'));
    } finally {
      if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
      else delete process.env.GEMINI_API_KEY;
      if (prevProvider !== undefined) process.env.AI_PROVIDER = prevProvider;
      else delete process.env.AI_PROVIDER;
    }
  });

  it('Test 20: Pre-translated interactive demo jobs are 100% QA-validated across samples in MSA', () => {
    for (const sampleId of ['detective-drama', 'classic-opening'] as const) {
      const demoJob = buildPreTranslatedDemoJob(sampleId);
      assert.equal(demoJob.isDemo, true);
      assert.equal(demoJob.demoSampleId, sampleId);
      assert.equal(demoJob.stage, 'completed');
      assert.equal(demoJob.arabicDialect, 'msa');
      assert.equal(demoJob.translatedCount, demoJob.totalEntries);
      assert.ok(demoJob.contextProfile);
      assert.ok(demoJob.glossary.length > 0);
      assert.ok(demoJob.validationReport);
      assert.equal(demoJob.validationReport.isFullyValidated, true);
      assert.equal(demoJob.validationReport.qualityScore, 100);
      assert.equal(demoJob.validationReport.unresolvedErrorsCount, 0);
      assert.equal(demoJob.validationReport.unresolvedWarningsCount, 0);

      for (const entry of demoJob.entries) {
        assert.ok(entry.translatedText && entry.translatedText.trim().length > 0);
        for (const tag of entry.formattingTags) {
          assert.ok(
            entry.translatedText.includes(tag),
            `Expected tag ${tag} in demo ${sampleId} entry #${entry.sequence}`
          );
        }
      }
    }
  });

  it('Test 21: Malformed JSON recovery handles speakerToAddressee, trailing commas, responseSchema, and automatic batch splitting', async () => {
    // 1. Slice-based fallback recovers entries with speakerToAddressee, unescaped quotes, and truncated trailing entries
    const malformedWithSpeaker = `{
      "translations": [
        {
          "sequence": 256,
          "speakerToAddressee": "Penelope(F) -> Odysseus(M)",
          "translatedText": "إذن لن تكون ذكراك\\nهي من يتخذ قراراتي."
        },
        {
          "sequence": 257,
          "speakerToAddressee": "Odysseus(M) -> Penelope(F)",
          "translatedText": "قال "أوديسيوس" هذه الحقيقة\\\\نعم"
        },
        {
          "sequence": 258,
          "speakerToAddressee": "Odysseus(M) -> Penelope(F)",
          "translatedText": "نص مبتور غير مكتمل`;

    const recovered = extractJsonFromResponse(malformedWithSpeaker) as {
      translations: Array<{
        sequence: number;
        speakerToAddressee?: string;
        translatedText: string;
      }>;
    };
    assert.equal(recovered.translations.length, 2);
    assert.equal(recovered.translations[0].sequence, 256);
    assert.equal(recovered.translations[0].speakerToAddressee, 'Penelope(F) -> Odysseus(M)');
    assert.equal(
      recovered.translations[0].translatedText,
      'إذن لن تكون ذكراك\nهي من يتخذ قراراتي.'
    );
    assert.equal(recovered.translations[1].sequence, 257);
    assert.equal(recovered.translations[1].speakerToAddressee, 'Odysseus(M) -> Penelope(F)');
    assert.equal(
      recovered.translations[1].translatedText,
      'قال "أوديسيوس" هذه الحقيقة\\نعم'
    );

    // 2. Trailing-comma repair recovers almost-valid JSON cleanly
    const withTrailingCommas = `{
      "translations": [
        {
          "sequence": 10,
          "speakerToAddressee": "Penelope(F) -> Odysseus(M)",
          "translatedText": "مرحباً بعودتك.",
        },
      ],
      "newGlossaryTerms": [],
    }`;
    const parsedTrailing = extractJsonFromResponse(withTrailingCommas) as {
      translations: Array<{
        sequence: number;
        speakerToAddressee?: string;
        translatedText: string;
      }>;
      newGlossaryTerms: unknown[];
    };
    assert.equal(parsedTrailing.translations.length, 1);
    assert.equal(parsedTrailing.translations[0].sequence, 10);
    assert.equal(parsedTrailing.translations[0].speakerToAddressee, 'Penelope(F) -> Odysseus(M)');
    assert.equal(parsedTrailing.translations[0].translatedText, 'مرحباً بعودتك.');

    // 3. Batch splitting & responseSchema forwarding in translateSingleBatchStateless
    const capturedRequests: AIGenerateRequest[] = [];
    const splitTestAdapter: AIProviderAdapter = {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      isConfigured: () => true,
      getMissingConfigMessage: () => '',
      async generateText(): Promise<AIGenerateResponse> {
        throw new Error('Unused in structured mock');
      },
      async generateStructured<T>(
        request: AIGenerateRequest,
        schema: z.ZodType<T>
      ): Promise<{ data: T; provider: 'gemini'; model: string }> {
        capturedRequests.push(request);
        const marker = '=== TARGET SUBTITLE BATCH TO TRANSLATE';
        const afterMarker = request.userPrompt.slice(request.userPrompt.indexOf(marker));
        const firstBracket = afterMarker.indexOf('[');
        const endMarker = afterMarker.indexOf('=== UPCOMING LOOKAHEAD');
        const jsonSlice =
          endMarker !== -1
            ? afterMarker.slice(firstBracket, endMarker).trim()
            : afterMarker.slice(firstBracket, afterMarker.lastIndexOf(']') + 1).trim();
        const entries = JSON.parse(jsonSlice) as Array<{ sequence: number }>;

        if (entries.length > 2) {
          throw new Error(
            'AI request failed after 3 attempts (gemini/gemini-3.1-flash-lite): Model response did not contain valid JSON. Raw excerpt: { "translations": ['
          );
        }

        const payload = {
          translations: entries.map((e) => ({
            sequence: e.sequence,
            speakerToAddressee: 'Penelope(F) -> Odysseus(M)',
            translatedText: `سطر مترجم رقم ${e.sequence}`,
          })),
          newGlossaryTerms: [],
        };
        return {
          data: schema.parse(payload),
          provider: 'gemini',
          model: 'gemini-3.1-flash-lite',
        };
      },
    };

    const sampleBatch = parseSrtContent(
      [
        '256\n00:10:00,000 --> 00:10:02,000\nThen your memory will not\nmake my choices.',
        '257\n00:10:02,500 --> 00:10:04,500\nI waited twenty winters.',
        '258\n00:10:05,000 --> 00:10:07,000\nThe sea knows no mercy.',
        '259\n00:10:07,500 --> 00:10:09,500\nIthaca still remembers your name.',
      ].join('\n\n')
    ).entries;

    const statelessResult = await translateSingleBatchStateless({
      batchEntries: sampleBatch,
      precedingEntries: [],
      followingEntries: [],
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: DEFAULT_PREFS,
      glossary: [],
      aiAdapter: splitTestAdapter,
    });

    assert.equal(statelessResult.translations.length, 4);
    assert.deepEqual(
      statelessResult.translations.map((t) => t.sequence),
      [256, 257, 258, 259]
    );
    for (const item of statelessResult.translations) {
      assert.equal(item.speakerToAddressee, 'Penelope(F) -> Odysseus(M)');
    }
    assert.equal(capturedRequests.length, 3);
    for (const req of capturedRequests) {
      assert.ok(req.responseSchema, 'Expected responseSchema on batch translation request');
      assert.equal(req.responseSchema.type, 'OBJECT');
      const props = req.responseSchema.properties as Record<string, unknown>;
      assert.ok(props && 'translations' in props);
    }
  });
});

describe('Song Translation Engine', () => {
  const BASE_SONG_PREFS: SongPreferencesConfig = {
    style: 'poetic_balanced',
    includeExplanations: false,
    preserveProfanity: true,
    unifyRefrains: true,
  };

  it('parses plain lyrics with section headers and collapsed blank stanza dividers', () => {
    const raw = `

[Verse 1]
Line one here
Line two here


[Chorus]
Repeat me forever
Repeat me again

`;
    assert.equal(detectSongInputFormat(raw), 'plain');
    const { lines } = parsePlainLyrics(raw);
    assert.equal(lines[0].kind, 'section');
    assert.equal(lines[0].sectionName, 'Verse 1');
    assert.equal(lines[1].kind, 'lyric');
    assert.equal(lines[1].sectionName, 'Verse 1');
    assert.equal(lines[3].kind, 'blank');
    assert.equal(lines[4].kind, 'section');
    assert.equal(lines[4].sectionName, 'Chorus');
    assert.equal(lines[5].sectionName, 'Chorus');
    assert.equal(lines.filter((l) => l.kind === 'lyric').length, 4);
  });

  it('parses LRC metadata and expands multi-timestamp chorus lines chronologically', () => {
    const raw = `[ti:Night Drive]
[ar:Demo Artist]
[al:City Lights]
[offset:0]
[00:10.50]First verse line
[00:25.00][01:05.25]Repeated chorus line
[00:40.00]
[00:45.10]Second verse line`;

    assert.equal(detectSongInputFormat(raw, 'night.lrc'), 'lrc');
    const parsed = parseLrcLyrics(raw);
    assert.equal(parsed.title, 'Night Drive');
    assert.equal(parsed.artist, 'Demo Artist');
    assert.equal(parsed.album, 'City Lights');
    assert.equal(parsed.lines.length, 4);
    assert.deepEqual(
      parsed.lines.map((l) => l.originalText),
      [
        'First verse line',
        'Repeated chorus line',
        'Second verse line',
        'Repeated chorus line',
      ]
    );
    assert.ok((parsed.lines[0].startMs ?? 0) < (parsed.lines[1].startMs ?? 0));
    assert.ok((parsed.lines[2].startMs ?? 0) < (parsed.lines[3].startMs ?? 0));

    const songJob: SongJob = {
      id: 'song_lrc_test',
      title: parsed.title || 'Night Drive',
      artist: parsed.artist,
      inputFormat: 'lrc',
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: BASE_SONG_PREFS,
      lines: parsed.lines.map((l) => ({ ...l, translatedText: `ترجمة: ${l.originalText}` })),
      lyricLineCount: parsed.lines.length,
      status: 'completed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const lrcOut = formatSongAsLrc(songJob, 'translated');
    assert.ok(lrcOut.includes('[ti:Night Drive]'));
    assert.ok(lrcOut.includes('[ar:Demo Artist]'));
    assert.ok(lrcOut.includes('[00:25.00]ترجمة: Repeated chorus line'));
    assert.ok(lrcOut.includes('[01:05.25]ترجمة: Repeated chorus line'));
  });

  it('parses SRT lyrics and exports valid SRT with Arabic RTL marks and Western digits', () => {
    const rawSrt = `1
00:00:05,000 --> 00:00:08,500
♪ Walking through the rain ♪

2
00:00:09,000 --> 00:00:12,000
Waiting for 2025`;

    const parsed = parseSrtLyrics(rawSrt, 'track.srt');
    assert.equal(parsed.isValid, true);
    assert.equal(parsed.lines.length, 2);
    assert.equal(parsed.lines[0].originalText, 'Walking through the rain');
    assert.equal(parsed.lines[0].srtStart, '00:00:05,000');
    assert.equal(parsed.lines[0].srtEnd, '00:00:08,500');

    const songJob: SongJob = {
      id: 'song_srt_test',
      title: 'Rain',
      inputFormat: 'srt',
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: BASE_SONG_PREFS,
      lines: [
        { ...parsed.lines[0], translatedText: 'أسير تحت المطر...' },
        { ...parsed.lines[1], translatedText: 'بانتظار عام ٢٠٢٥.' },
      ],
      lyricLineCount: 2,
      status: 'completed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const srtOut = formatSongAsSrt(songJob, 'translated');
    assert.ok(srtOut.includes('00:00:05,000 --> 00:00:08,500'));
    assert.ok(srtOut.includes('00:00:09,000 --> 00:00:12,000'));
    assert.ok(srtOut.includes('\u200F'), 'Expected RTL mark on Arabic SRT output');
    assert.ok(srtOut.includes('2025'), 'Expected Western digits normalized from Eastern Arabic-Indic');
    assert.ok(!srtOut.includes('٢٠٢٥'));
  });

  it('formats plain text in translated and bilingual modes with optional explanations', () => {
    const { lines } = parsePlainLyrics('[Chorus]\nBurn the bridges\nChase the sun');
    const songJob: SongJob = {
      id: 'song_txt_test',
      title: 'Bridges',
      inputFormat: 'plain',
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: { ...BASE_SONG_PREFS, includeExplanations: true },
      lines: lines.map((l) => {
        if (l.kind !== 'lyric') return l;
        if (l.originalText === 'Burn the bridges') {
          return {
            ...l,
            translatedText: 'لا أترك طريقاً للعودة',
            explanation: 'تعبير مجازي يعني قطع كل سبل الرجوع للماضي.',
          };
        }
        return { ...l, translatedText: 'أطارد الشمس' };
      }),
      lyricLineCount: 2,
      status: 'completed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const translatedOnly = formatSongAsText(songJob, 'translated', { includeExplanations: false });
    assert.ok(translatedOnly.includes('[Chorus]'));
    assert.ok(translatedOnly.includes('لا أترك طريقاً للعودة'));
    assert.ok(!translatedOnly.includes('Burn the bridges'));
    assert.ok(!translatedOnly.includes('تعبير مجازي'));

    const bilingualWithNotes = formatSongAsText(songJob, 'bilingual', { includeExplanations: true });
    assert.ok(bilingualWithNotes.includes('Burn the bridges\nلا أترك طريقاً للعودة'));
    assert.ok(bilingualWithNotes.includes('(تعبير مجازي يعني قطع كل سبل الرجوع للماضي.)'));
  });

  it('toggles explanation instructions strictly based on includeExplanations and includes dialect rules', () => {
    const parsed = parseSongInput('[Chorus]\nWe broke the mold');

    const offPrompt = buildSongTranslationPrompts({
      targetLines: parsed.lines.filter((l) => l.kind === 'lyric'),
      fullLines: parsed.lines,
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'egyptian',
      preferences: { ...BASE_SONG_PREFS, includeExplanations: false, unifyRefrains: true },
    });
    assert.ok(offPrompt.systemPrompt.includes('DO NOT generate any "explanation" field'));
    assert.ok(offPrompt.systemPrompt.includes('Egyptian Colloquial Arabic'));
    assert.ok(offPrompt.systemPrompt.includes('REFRAIN UNITY'));

    const onPrompt = buildSongTranslationPrompts({
      targetLines: parsed.lines.filter((l) => l.kind === 'lyric'),
      fullLines: parsed.lines,
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: { ...BASE_SONG_PREFS, includeExplanations: true },
    });
    assert.ok(onPrompt.systemPrompt.includes('MEANING NOTES (ENABLED)'));
    assert.ok(onPrompt.systemPrompt.includes('Contemporary Modern Standard Arabic'));
  });

  it('runs analyze -> translate -> proofread -> regenerate with 1-to-1 line alignment and refrain unity', async () => {
    const parsed = parsePlainLyrics(`[Verse 1]
Cold city lights burn low
[Chorus]
We still chase the dawn
[Verse 2]
Empty streets know my name
[Chorus]
We still chase the dawn`);

    const mockAdapter: AIProviderAdapter = {
      provider: 'gemini',
      model: 'mock-song-model',
      isConfigured: () => true,
      getMissingConfigMessage: () => '',
      async generateText() {
        return { content: '', provider: 'gemini', model: 'mock-song-model' };
      },
      async generateStructured<T>(
        req: AIGenerateRequest,
        schema: z.ZodType<T>
      ): Promise<{ data: T; provider: 'gemini'; model: string }> {
        if (req.systemPrompt.includes('Analyze') || req.userPrompt.includes('Analyze the song')) {
          return {
            data: schema.parse({
              genre: 'Indie Pop',
              theme: 'Longing for hope after loss',
              tone: 'Bittersweet',
              speaker: 'Male narrator addressing a former lover',
              metaphors: [
                {
                  expression: 'chase the dawn',
                  lines: [3, 7],
                  type: 'metaphor',
                  meaning: 'Hold on to hope for a better tomorrow',
                  approach: 'Poetic Arabic metaphor',
                },
              ],
              choruses: [
                {
                  line: 'We still chase the dawn',
                  lines: [3, 7],
                  translation: 'ما زلنا نطارد الفجر',
                },
              ],
            }),
            provider: 'gemini',
            model: 'mock-song-model',
          };
        }

        if (req.systemPrompt.includes('Senior Song Translation Editor')) {
          return {
            data: schema.parse({
              fixes: [
                {
                  index: 5,
                  translatedText: 'الشوارع الخالية تحفظ اسمي',
                  reason: 'More poetic wording',
                },
              ],
            }),
            provider: 'gemini',
            model: 'mock-song-model',
          };
        }

        if (req.systemPrompt.includes('alternative renderings for a single lyric line')) {
          return {
            data: schema.parse({
              translatedText: 'أضواء المدينة الباردة تخفت',
              alternatives: [
                'تخفت أنوار المدينة الباردة',
                'أنوار المدينة الباردِ تخبو',
                'تتلاشى أضواء المدينة الباردة',
              ],
              explanation: 'صياغة أكثر شاعرية.',
            }),
            provider: 'gemini',
            model: 'mock-song-model',
          };
        }

        // Translation response intentionally returns slightly drifted second chorus to verify refrain unity
        return {
          data: schema.parse({
            translations: [
              { index: 2, translatedText: 'تخفت أضواء المدينة الباردة' },
              { index: 4, translatedText: 'ما زلنا نطارد الفجر' },
              { index: 6, translatedText: 'الشوارع الفارغة تعرف اسمي' },
              { index: 8, translatedText: 'لا نزال نلاحق الصبح' },
            ],
          }),
          provider: 'gemini',
          model: 'mock-song-model',
        };
      },
    };

    const analyzed = await analyzeSongStateless({
      lines: parsed.lines,
      title: 'Dawn',
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: BASE_SONG_PREFS,
      aiAdapter: mockAdapter,
    });
    assert.equal(analyzed.contextProfile.detectedGenre, 'Indie Pop');
    assert.equal(analyzed.contextProfile.refrains.length, 1);

    const translated = await translateSongLinesStateless({
      lines: parsed.lines,
      contextProfile: analyzed.contextProfile,
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: BASE_SONG_PREFS,
      aiAdapter: mockAdapter,
    });

    const chorusLines = translated.lines.filter(
      (l) => l.kind === 'lyric' && l.originalText === 'We still chase the dawn'
    );
    assert.equal(chorusLines.length, 2);
    assert.equal(chorusLines[0].translatedText, chorusLines[1].translatedText);
    assert.equal(chorusLines[0].explanation, undefined);

    const proofread = await proofreadSongStateless({
      lines: translated.lines,
      contextProfile: analyzed.contextProfile,
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: BASE_SONG_PREFS,
      aiAdapter: mockAdapter,
    });
    assert.ok(proofread.lines.every((l) => l.kind !== 'lyric' || Boolean(l.translatedText)));

    const regen = await regenerateSongLineStateless({
      targetLine: proofread.lines[1],
      surroundingLines: proofread.lines,
      contextProfile: analyzed.contextProfile,
      sourceLanguage: 'en',
      targetLanguage: 'ar',
      arabicDialect: 'msa',
      preferences: BASE_SONG_PREFS,
      aiAdapter: mockAdapter,
    });
    assert.equal(regen.translatedText, 'أضواء المدينة الباردة تخفت');
    assert.equal(regen.alternatives.length, 3);
  });
});
