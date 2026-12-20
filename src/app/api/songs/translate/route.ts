import { NextRequest, NextResponse } from 'next/server';
import { resolveRequestAIAdapter } from '@/lib/ai/providers';
import { checkRateLimit } from '@/lib/security/rate-limiter';
import { translateSongLinesStateless } from '@/lib/songs/engine';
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
  const rate = checkRateLimit(req, 'songs-translate', 120);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait a moment.' },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const {
      lines,
      contextProfile,
      sourceLanguage = 'en',
      targetLanguage = 'ar',
      arabicDialect = 'msa',
      preferences,
      userAIConfig,
    } = body as {
      lines?: SongLine[];
      contextProfile?: SongContextProfile;
      sourceLanguage?: string;
      targetLanguage?: string;
      arabicDialect?: ArabicDialect;
      preferences?: Partial<SongPreferencesConfig>;
      userAIConfig?: UserClientAIConfig;
    };

    if (!Array.isArray(lines) || !lines.some((l) => l && l.kind === 'lyric' && l.originalText?.trim())) {
      return NextResponse.json(
        { error: 'Song lyric lines are required for translation.' },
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

    const result = await translateSongLinesStateless({
      lines,
      contextProfile,
      sourceLanguage,
      targetLanguage,
      arabicDialect,
      preferences: mergedPrefs,
      aiAdapter,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to translate song lyrics.',
      },
      { status: 500 }
    );
  }
}
