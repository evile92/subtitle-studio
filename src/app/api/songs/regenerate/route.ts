import { NextRequest, NextResponse } from 'next/server';
import { resolveRequestAIAdapter } from '@/lib/ai/providers';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { regenerateSongLineStateless } from '@/lib/songs/engine';
import type { ArabicDialect, UserClientAIConfig } from '@/types/subtitle';
import type {
  SongContextProfile,
  SongLine,
  SongPreferencesConfig,
} from '@/types/song';

const DEFAULT_SONG_PREFS: SongPreferencesConfig = {
  style: 'poetic_balanced',
  includeExplanations: false,
  preserveProfanity: true,
  unifyRefrains: true,
};

export async function POST(req: NextRequest) {
  const rate = checkRateLimit(req, 'songs-regenerate', 120);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait a moment.' },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const {
      targetLine,
      surroundingLines,
      contextProfile,
      sourceLanguage = 'en',
      targetLanguage = 'ar',
      arabicDialect = 'msa',
      preferences,
      customDirective,
      userAIConfig,
    } = body as {
      targetLine?: SongLine;
      surroundingLines?: SongLine[];
      contextProfile?: SongContextProfile;
      sourceLanguage?: string;
      targetLanguage?: string;
      arabicDialect?: ArabicDialect;
      preferences?: Partial<SongPreferencesConfig>;
      customDirective?: string;
      userAIConfig?: UserClientAIConfig;
    };

    if (!targetLine || typeof targetLine.originalText !== 'string' || !targetLine.originalText.trim()) {
      return NextResponse.json(
        { error: 'A valid target lyric line is required.' },
        { status: 400 }
      );
    }

    const aiAdapter = resolveRequestAIAdapter(userAIConfig);
    if (!aiAdapter.isConfigured()) {
      return NextResponse.json(
        { error: aiAdapter.getMissingConfigMessage() },
        { status: 400 }
      );
    }

    const mergedPrefs: SongPreferencesConfig = {
      ...DEFAULT_SONG_PREFS,
      ...preferences,
    };

    const result = await regenerateSongLineStateless({
      targetLine,
      surroundingLines: Array.isArray(surroundingLines) ? surroundingLines : [targetLine],
      contextProfile,
      sourceLanguage,
      targetLanguage,
      arabicDialect,
      preferences: mergedPrefs,
      customDirective,
      aiAdapter,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to regenerate lyric line.',
      },
      { status: 500 }
    );
  }
}
