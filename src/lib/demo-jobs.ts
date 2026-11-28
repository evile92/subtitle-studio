import type {
  ArabicDialect,
  GlossaryItem,
  GlobalContextProfile,
  TranslationJob,
  TranslationPreferencesConfig,
} from '@/types/subtitle';
import { SAMPLE_SUBTITLE_FILES } from '@/lib/sample-subtitles';
import { parseSrtContent } from '@/lib/srt/parser';
import { createContextualBatches } from '@/lib/translation/chunker';
import { validateAndRepairTranslations } from '@/lib/translation/validator';

export type DemoDialect = 'msa' | 'egyptian';

interface DemoLineTranslation {
  translatedText: string;
  speakerToAddressee?: string;
}

interface DemoSampleBundle {
  contextProfile: Omit<
    GlobalContextProfile,
    'analyzedEntryCount' | 'totalEntriesInFile' | 'analysisPassCount' | 'generatedAt'
  >;
  glossary: GlossaryItem[];
  translationsByDialect: Record<DemoDialect, Record<number, DemoLineTranslation>>;
}

const DEFAULT_DEMO_PREFERENCES: TranslationPreferencesConfig = {
  style: 'natural',
  preserveMeaning: true,
  prioritizeNaturalDialogue: true,
  preserveHumorAndSarcasm: true,
  translateIdiomsByMeaning: true,
  preserveProfanity: true,
  preserveCulturalReferences: true,
  maintainConsistentNames: true,
  batchSize: 35,
  contextOverlapSize: 6,
};

const DEMO_BUNDLES: Record<string, DemoSampleBundle> = {
  'detective-drama': {
    contextProfile: {
      subjectAndStoryline:
        'Detective Elena Vance confronts her former partner Marcus Thorne in Cairo after the Aegis Syndicate compromises Project Horizon and puts both of their names on Director Vance’s encrypted ledger.',
      narrativeContextAndGenre: 'Noir Crime Thriller / Mystery Drama',
      overallTone: 'Tense, sarcastic, urgent, guarded trust',
      speechPatternsSummary:
        'Elena speaks with razor-sharp sarcasm and idiomatic wit; Marcus is urgent, pragmatic, and direct.',
      characters: [
        {
          name: 'Elena Vance',
          translatedName: 'إيلينا فانس',
          gender: 'female',
          role: 'Lead Detective',
          personalityAndTone: 'Sharp, sarcastic, guarded yet loyal',
          formalityLevel: 'informal',
          relationships: 'Former partner of Marcus; cautious around Director Vance and Victor',
        },
        {
          name: 'Marcus Thorne',
          translatedName: 'ماركوس ثورن',
          gender: 'male',
          role: 'Operative / Former Partner',
          personalityAndTone: 'Urgent, pragmatic, focused on survival',
          formalityLevel: 'informal',
          relationships: 'Former partner of Elena; hunted by the Aegis Syndicate',
        },
        {
          name: 'Director Vance',
          translatedName: 'المدير فانس',
          gender: 'male',
          role: 'Intelligence Director',
          personalityAndTone: 'Authoritative, secretive',
          formalityLevel: 'formal',
          relationships: 'Keeps the encrypted ledger',
        },
        {
          name: 'Victor',
          translatedName: 'فيكتور',
          gender: 'male',
          role: 'Antagonist',
          personalityAndTone: 'Ruthless, calculating',
          formalityLevel: 'formal',
          relationships: 'Threatening both Elena and Marcus over the Glass Archive key',
        },
      ],
      plotDevelopments: [
        'Marcus resurfaces in Cairo pursued by the Aegis Syndicate.',
        'Project Horizon is compromised and both protagonists appear on Director Vance’s encrypted ledger.',
        'Elena reluctantly agrees to help Marcus protect the Glass Archive key before Victor finds out.',
      ],
      idiomsAndNuances: [
        {
          sequenceNumbers: [4],
          originalExpression: 'Piece of cake, right?',
          type: 'sarcasm',
          intendedMeaning: 'Ironic dismissal of how reckless Marcus was to lead danger straight to her.',
          recommendedTranslationStrategy: 'Translate with matching biting sarcasm rather than literally.',
        },
        {
          sequenceNumbers: [6],
          originalExpression: "You're barking up the wrong tree",
          type: 'idiom',
          intendedMeaning: 'You are mistaken if you expect me to protect you again.',
          recommendedTranslationStrategy: 'Use a natural Arabic idiom conveying futility/wrong target.',
        },
        {
          sequenceNumbers: [8],
          originalExpression: 'Someone spilled the beans',
          type: 'idiom',
          intendedMeaning: 'Someone leaked the secret last night.',
          recommendedTranslationStrategy: 'Render idiomatically as leaking the secret.',
        },
        {
          sequenceNumbers: [10],
          originalExpression: 'catch us off guard',
          type: 'idiom',
          intendedMeaning: 'Do not let Victor ambush or surprise us unprepared.',
          recommendedTranslationStrategy: 'Translate naturally as taking us by surprise.',
        },
      ],
      arabicLocalizationGuidance:
        'Use feminine verb/pronoun forms when addressing Elena (أنتِ، معكِ، تجرئين) and masculine forms when addressing Marcus (أنتَ، عدتَ، معطفكَ). Preserve all <i>, <b>, and ♪ tags.',
    },
    glossary: [
      { id: 'demo-g1', sourceTerm: 'Elena', targetTerm: 'إيلينا', category: 'character', gender: 'female' },
      { id: 'demo-g2', sourceTerm: 'Marcus', targetTerm: 'ماركوس', category: 'character', gender: 'male' },
      { id: 'demo-g3', sourceTerm: 'Cairo', targetTerm: 'القاهرة', category: 'location' },
      { id: 'demo-g4', sourceTerm: 'Aegis Syndicate', targetTerm: 'نقابة إيجيس', category: 'organization' },
      { id: 'demo-g5', sourceTerm: 'Project Horizon', targetTerm: 'مشروع الأفق', category: 'terminology' },
      { id: 'demo-g6', sourceTerm: 'Director Vance', targetTerm: 'المدير فانس', category: 'character', gender: 'male' },
      { id: 'demo-g7', sourceTerm: 'Glass Archive', targetTerm: 'الأرشيف الزجاجي', category: 'terminology' },
      { id: 'demo-g8', sourceTerm: 'Victor', targetTerm: 'فيكتور', category: 'character', gender: 'male' },
    ],
    translationsByDialect: {
      msa: {
        1: { translatedText: '<i>[دويّ رعد يجلجل في الأفق البعيد]</i>' },
        2: {
          translatedText: 'إيلينا: لم أتوقع يوماً أن تعود إلى القاهرة يا ماركوس.',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        3: {
          translatedText: 'ماركوس: لم يكن أمامي خيار آخر يا إيلينا.\nلقد عثرت عليّ نقابة إيجيس.',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        4: {
          translatedText: 'إيلينا: يا للروعة! وقررتَ أن تجلبهم\nإلى عتبة داري مباشرة؟ أمر هيّن جداً، أليس كذلك؟',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        5: {
          translatedText: 'ماركوس: كفّي عن السخرية. تعلمين أنني ما كنتُ لأعرّض\nحياتكِ للخطر لولا أن مشروع الأفق قد انكشف.',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        6: {
          translatedText: 'إيلينا: أنتَ تطرق الباب الخطأ إن ظننتَ\nأنني سأتستر عليكَ مجدداً.',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        7: {
          translatedText: 'ماركوس: <i>اسمعيني جيداً، اسمانا معاً\nمدرجان بالفعل في سجل المدير فانس المشفّر.</i>',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        8: {
          translatedText: '- هل أنتَ جاد؟\n- جاد تماماً. أحدهم أفشى السر الليلة الماضية.',
          speakerToAddressee: 'Elena(F) <-> Marcus(M)',
        },
        9: {
          translatedText: 'إيلينا: <b>إذا علم فيكتور أن بحوزتنا مفتاح الأرشيف الزجاجي،\nفقد انتهينا معاً.</b>',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        10: {
          translatedText: 'ماركوس: إذاً لا تدعيه يباغتنا على حين غرة.\nهل أنتِ معي يا شريكتي، أم أواجه الأمر وحدي؟',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        11: { translatedText: '♪ <i>ظلالٌ تنسدل فوق النيل</i> ♪' },
        12: {
          translatedText: 'إيلينا: حسناً. التقط معطفكَ قبل أن أغيّر رأيي.',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
      },
      egyptian: {
        1: { translatedText: '<i>[صوت رعد بيدوّي من بعيد]</i>' },
        2: {
          translatedText: 'إيلينا: عمري ما تخيلت إنك ترجع القاهرة تاني يا ماركوس.',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        3: {
          translatedText: 'ماركوس: ماكانش قدامي اختيار تاني يا إيلينا.\nنقابة إيجيس وصلت لي.',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        4: {
          translatedText: 'إيلينا: يا سلام! وقررت تجيبهم\nلحد باب بيتي؟ الموضوع سهل خالص، مش كده؟',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        5: {
          translatedText: 'ماركوس: بطّلي تريقة. إنتِ عارفة إني عمري ما كنت هخاطر\nبحياتك إلا لو مشروع الأفق اتكشف.',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        6: {
          translatedText: 'إيلينا: تبقى غلطان قوي لو فاكر\nإني هغطّي عليك تاني.',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        7: {
          translatedText: 'ماركوس: <i>اسمعيني كويس، اسمينا إحنا الاتنين\nمكتوبين خلاص في الدفتر المشفّر بتاع المدير فانس.</i>',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        8: {
          translatedText: '- إنتَ بتتكلم جد؟\n- جد جداً. في حد سرّب الكلام إمبارح بالليل.',
          speakerToAddressee: 'Elena(F) <-> Marcus(M)',
        },
        9: {
          translatedText: 'إيلينا: <b>لو فيكتور عرف إن معانا مفتاح الأرشيف الزجاجي،\nيبقى إحنا الاتنين رحنا في داهية.</b>',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
        10: {
          translatedText: 'ماركوس: يبقى ماتخليهوش ياخدنا على خوانة.\nإنتِ معايا يا شريكتي، ولا هكمّل لوحدي؟',
          speakerToAddressee: 'Marcus(M) -> Elena(F)',
        },
        11: { translatedText: '♪ <i>ضلال بتنزل فوق النيل</i> ♪' },
        12: {
          translatedText: 'إيلينا: خلاص ماشي. هات الجاكيت بتاعك قبل ما أغيّر رأيي.',
          speakerToAddressee: 'Elena(F) -> Marcus(M)',
        },
      },
    },
  },
  'classic-opening': {
    contextProfile: {
      subjectAndStoryline:
        'A tense nocturnal rendezvous where an operative explains why he had to return after Nadia’s silent warning at the harbor while guards patrol outside.',
      narrativeContextAndGenre: 'Suspense Drama / Thriller',
      overallTone: 'Urgent, hushed, conspiratorial',
      speechPatternsSummary:
        'Short, guarded sentences shaped by immediate danger and unspoken trust.',
      characters: [
        {
          name: 'Speaker A (Male)',
          translatedName: 'المتحدث الأول',
          gender: 'male',
          role: 'Returning Operative',
          personalityAndTone: 'Urgent, determined',
          formalityLevel: 'informal',
          relationships: 'Knows Nadia and relies on his ally',
        },
        {
          name: 'Nadia',
          translatedName: 'نادية',
          gender: 'female',
          role: 'Harbor Informant',
          personalityAndTone: 'Silent, observant',
          formalityLevel: 'informal',
          relationships: 'Warned the speaker without words at the harbor',
        },
      ],
      plotDevelopments: [
        'An unexpected return forces a quiet confrontation.',
        'Nadia’s unspoken warning at the harbor signals danger.',
        'With guards right outside, both agree to finish what they started.',
      ],
      idiomsAndNuances: [
        {
          sequenceNumbers: [4],
          originalExpression: "She didn't have to say a word. I saw it in her eyes.",
          type: 'emotional_shift',
          intendedMeaning: 'The fear and truth were unmistakable in Nadia’s expression.',
          recommendedTranslationStrategy: 'Keep concise emotional rhythm across two balanced lines.',
        },
      ],
      arabicLocalizationGuidance:
        'Keep line lengths concise for fast suspense pacing and preserve <i> and <b> tags verbatim.',
    },
    glossary: [
      { id: 'demo-c1', sourceTerm: 'Nadia', targetTerm: 'نادية', category: 'character', gender: 'female' },
    ],
    translationsByDialect: {
      msa: {
        1: { translatedText: 'لم أظن أنكَ ستعود يوماً.' },
        2: { translatedText: 'لم يكن أمامي خيار آخر.' },
        3: { translatedText: '<i>هل أخبرتكَ نادية بما جرى في الميناء؟</i>' },
        4: { translatedText: 'لم تحتج أن تنطق بكلمة.\nرأيتُ ذلك في عينيها.' },
        5: { translatedText: '- الوقت ينفد منا.\n- اخفض صوتك! الحراس في الخارج تماماً.' },
        6: { translatedText: '<b>ثق بي، هذه المرة سننهي ما بدأناه.</b>' },
      },
      egyptian: {
        1: { translatedText: 'ماكنتش فاكر إنك هترجع تاني.' },
        2: { translatedText: 'ماكانش قدامي حل تاني.' },
        3: { translatedText: '<i>هي نادية قالت لك إيه اللي حصل في المينا؟</i>' },
        4: { translatedText: 'ما احتاجتش تقول ولا كلمة.\nشفت كل حاجة في عينيها.' },
        5: { translatedText: '- الوقت بيخلص مننا.\n- وطّي صوتك! الحراس واقفين بره على طول.' },
        6: { translatedText: '<b>صدقني، المرة دي هنخلّص اللي بدأناه.</b>' },
      },
    },
  },
};

export function buildPreTranslatedDemoJob(
  sampleId: string = 'detective-drama',
  dialect: DemoDialect = 'msa'
): TranslationJob {
  const sample =
    SAMPLE_SUBTITLE_FILES.find((s) => s.id === sampleId) || SAMPLE_SUBTITLE_FILES[0];
  const bundle = DEMO_BUNDLES[sample.id] || DEMO_BUNDLES['detective-drama'];
  const parsed = parseSrtContent(sample.content, sample.fileName);

  const batches = createContextualBatches(parsed.entries, {
    batchSize: DEFAULT_DEMO_PREFERENCES.batchSize,
    contextOverlapSize: DEFAULT_DEMO_PREFERENCES.contextOverlapSize,
  }).map((b) => ({
    ...b,
    status: 'completed' as const,
    attempts: 1,
    completedAt: new Date().toISOString(),
  }));

  const dialectTranslations = bundle.translationsByDialect[dialect];
  const populatedEntries = parsed.entries.map((entry) => {
    const lineDemo = dialectTranslations[entry.sequence];
    const translated = lineDemo?.translatedText || entry.originalText;
    return {
      ...entry,
      translatedText: translated,
      aiTranslatedText: translated,
      speakerToAddressee: lineDemo?.speakerToAddressee,
      status: 'translated' as const,
    };
  });

  const qaResult = validateAndRepairTranslations({
    originalEntries: parsed.entries,
    translatedEntries: populatedEntries,
    glossary: bundle.glossary,
    sourceLanguage: sample.sourceLanguage,
    targetLanguage: 'ar',
  });

  const now = new Date().toISOString();
  const byteSize = new TextEncoder().encode(sample.content).length;
  const arabicDialect: ArabicDialect = dialect === 'egyptian' ? 'egyptian' : 'msa';

  return {
    id: `demo_${sample.id}_${dialect}`,
    isDemo: true,
    demoSampleId: sample.id,
    fileName: sample.fileName,
    fileSize: byteSize,
    format: 'srt',
    sourceLanguage: sample.sourceLanguage,
    detectedSourceLanguage: sample.sourceLanguage,
    targetLanguage: 'ar',
    arabicDialect,
    preferences: { ...DEFAULT_DEMO_PREFERENCES },
    stage: 'completed',
    progressPercent: 100,
    translatedCount: qaResult.report.translatedEntryCount,
    totalEntries: parsed.entries.length,
    currentBatch: batches.length,
    totalBatches: batches.length,
    entries: qaResult.repairedEntries,
    contextProfile: {
      ...bundle.contextProfile,
      analyzedEntryCount: parsed.entries.length,
      totalEntriesInFile: parsed.entries.length,
      analysisPassCount: 1,
      generatedAt: now,
    },
    glossary: bundle.glossary.map((g) => ({ ...g })),
    batches,
    validationReport: qaResult.report,
    logs: [
      {
        timestamp: now,
        stage: 'completed',
        message: `Loaded pre-translated interactive demo (${sample.fileName}, ${dialect.toUpperCase()}).`,
        level: 'success',
      },
    ],
    warnings: [],
    aiProviderUsed: 'demo',
    aiModelUsed: 'Subtitle Studio Contextual Engine (Pre-Translated Sample)',
    createdAt: now,
    updatedAt: now,
    completedAt: now,
  };
}
