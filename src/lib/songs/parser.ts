import type { SongInputFormat, SongLine } from '@/types/song';
import { parseSrtContent } from '@/lib/srt/parser';
import { detectLanguageFromText } from '@/lib/languages';

const LRC_TIMESTAMP_GLOBAL_REGEX = /\[(\d{1,2}:\d{2}(?:[.:]\d{1,3})?)\]/g;
const LRC_METADATA_REGEX = /^\[([a-zA-Z]{2,10}):\s*([^\]]*)\]\s*$/;
const SRT_ARROW_REGEX = /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/;

const SECTION_KEYWORDS_REGEX =
  /^(?:intro|outro|verse|pre[-\s]?chorus|post[-\s]?chorus|chorus|hook|refrain|bridge|breakdown|interlude|instrumental|solo|drop|tag|coda|part|stanza|ad[-\s]?libs?|skit|spoken|rap|المقطع|مقطع|اللازمة|لازمة|الكورس|كورس|الجسر|جسر|المقدمة|مقدمة|الخاتمة|خاتمة|موسيقى|فاصل|إعادة|تكرار|موال)(?:\s*[:\-–—]?\s*[\dA-Za-z\u0600-\u06FF\s'’&/.()-]{0,36})?$/i;

function stripBom(raw: string): string {
  return raw.replace(/^\uFEFF/, '');
}

/**
 * Detects whether raw lyrics input is LRC, SRT, or plain lyrics text.
 */
export function detectSongInputFormat(
  content: string,
  fileName?: string
): 'lrc' | 'srt' | 'plain' {
  const lowerName = (fileName || '').toLowerCase();
  if (lowerName.endsWith('.lrc')) return 'lrc';
  if (lowerName.endsWith('.srt')) return 'srt';

  const sample = stripBom(content).trim();
  if (!sample) return 'plain';

  if (SRT_ARROW_REGEX.test(sample)) {
    return 'srt';
  }

  const lines = sample.split(/\r?\n/).slice(0, 30);
  let lrcTimestampLines = 0;
  for (const line of lines) {
    if (/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(line)) {
      lrcTimestampLines += 1;
    }
  }
  if (lrcTimestampLines >= 2 || (lrcTimestampLines === 1 && lines.length <= 2)) {
    return 'lrc';
  }

  return 'plain';
}

/**
 * Parses an LRC timestamp tag like "[01:23.45]", "[01:23.456]", or "01:23.45" into milliseconds.
 */
export function parseLrcTimestampToMs(tag: string): number {
  const cleaned = tag.trim().replace(/^\[/, '').replace(/\]$/, '');
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?$/);
  if (!match) return NaN;

  const minutes = parseInt(match[1], 10);
  const seconds = parseInt(match[2], 10);
  const fractionRaw = match[3] || '0';
  const ms = parseInt(fractionRaw.padEnd(3, '0').slice(0, 3), 10);

  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || !Number.isFinite(ms)) {
    return NaN;
  }

  return (minutes * 60 + seconds) * 1000 + ms;
}

/**
 * Formats milliseconds as an LRC timestamp tag "[mm:ss.xx]".
 */
export function msToLrcTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalCentiseconds = Math.floor(safe / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);

  return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(
    centiseconds
  ).padStart(2, '0')}]`;
}

/**
 * Parses LRC timed lyrics, extracting [ti:], [ar:], [al:] metadata tags and expanding
 * multi-timestamp lines (e.g. "[00:45.10][01:55.30]Chorus line") in chronological order.
 */
export function parseLrcLyrics(raw: string): {
  lines: SongLine[];
  title?: string;
  artist?: string;
  album?: string;
} {
  const cleaned = stripBom(raw).replace(/\r\n?/g, '\n');
  const rawLines = cleaned.split('\n');

  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;

  const expanded: Array<{ startMs: number; lrcTag: string; text: string; order: number }> = [];
  let orderCounter = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Metadata tags: [ti:...], [ar:...], [al:], ignore [offset:], [by:], [length:], etc.
    const metaMatch = trimmed.match(LRC_METADATA_REGEX);
    if (metaMatch && !/^\d{1,2}$/.test(metaMatch[1])) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === 'ti' && val) title = val;
      else if (key === 'ar' && val) artist = val;
      else if (key === 'al' && val) album = val;
      continue;
    }

    // Collect one or more leading/inline LRC timestamps on the same line
    const tags: Array<{ rawTag: string; ms: number; endIdx: number }> = [];
    LRC_TIMESTAMP_GLOBAL_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = LRC_TIMESTAMP_GLOBAL_REGEX.exec(trimmed)) !== null) {
      // Only treat contiguous leading timestamp tags as cue timings
      if (tags.length === 0 && match.index > 0) break;
      if (tags.length > 0 && match.index !== tags[tags.length - 1].endIdx) break;
      const ms = parseLrcTimestampToMs(match[1]);
      if (Number.isFinite(ms)) {
        tags.push({
          rawTag: `[${match[1]}]`,
          ms,
          endIdx: match.index + match[0].length,
        });
      }
    }

    if (tags.length === 0) continue;

    const text = trimmed
      .slice(tags[tags.length - 1].endIdx)
      .replace(/<\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, '') // Strip enhanced-LRC inline word tags
      .trim();

    if (!text) continue; // Skip blank instrumental timestamp markers

    for (const tag of tags) {
      expanded.push({
        startMs: tag.ms,
        lrcTag: tag.rawTag,
        text,
        order: orderCounter++,
      });
    }
  }

  expanded.sort((a, b) => (a.startMs !== b.startMs ? a.startMs - b.startMs : a.order - b.order));

  const lines: SongLine[] = expanded.map((item, idx) => {
    const next = expanded[idx + 1];
    const endMs =
      next && next.startMs > item.startMs
        ? Math.min(next.startMs, item.startMs + 10000)
        : item.startMs + 4000;

    return {
      index: idx + 1,
      kind: 'lyric',
      originalText: item.text,
      startMs: item.startMs,
      endMs,
      lrcTag: msToLrcTimestamp(item.startMs),
      status: 'pending',
    };
  });

  return { lines, title, artist, album };
}

function cleanMusicSymbols(text: string): string {
  const collapsed = text
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
    .trim();

  const stripped = collapsed
    .replace(/^[♪♫\s]+/, '')
    .replace(/[♪♫\s]+$/, '')
    .trim();

  return stripped || collapsed;
}

/**
 * Parses SRT lyrics by reusing the existing SRT parser and mapping cues to SongLines.
 */
export function parseSrtLyrics(
  raw: string,
  fileName?: string
): { lines: SongLine[]; isValid: boolean; error?: string } {
  const parsed = parseSrtContent(stripBom(raw), fileName);
  if (!parsed.isValid || parsed.entries.length === 0) {
    return {
      lines: [],
      isValid: false,
      error: parsed.errors[0] || 'Invalid or empty SRT subtitle file.',
    };
  }

  const lines: SongLine[] = parsed.entries
    .map((entry, idx): SongLine => ({
      index: idx + 1,
      kind: 'lyric',
      originalText: cleanMusicSymbols(entry.cleanText || entry.originalText),
      startMs: entry.startMs,
      endMs: entry.endMs,
      srtStart: entry.startTime,
      srtEnd: entry.endTime,
      lrcTag: msToLrcTimestamp(entry.startMs),
      status: 'pending',
    }))
    .filter((line) => line.originalText.length > 0)
    .map((line, idx) => ({ ...line, index: idx + 1 }));

  return { lines, isValid: lines.length > 0 };
}

function extractSectionHeaderLabel(trimmed: string): string | null {
  const bracketMatch = trimmed.match(/^\[([^\]]{1,60})\]$/);
  if (bracketMatch) {
    const inner = bracketMatch[1].trim();
    if (SECTION_KEYWORDS_REGEX.test(inner)) {
      return inner;
    }
    return null;
  }

  const parenMatch = trimmed.match(/^\(([^)]{1,50})\)$/);
  if (parenMatch) {
    const inner = parenMatch[1].trim();
    if (SECTION_KEYWORDS_REGEX.test(inner)) {
      return inner;
    }
  }

  return null;
}

/**
 * Parses plain lyrics text, detecting section headers like [Verse 1], [Chorus],
 * [المقطع 1], [اللازمة], and preserving blank stanza dividers.
 */
export function parsePlainLyrics(raw: string): { lines: SongLine[] } {
  const normalized = stripBom(raw).replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');

  const lines: SongLine[] = [];
  let currentSection: string | undefined;
  let lastWasBlank = true; // Trim leading blank lines

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      if (!lastWasBlank && lines.length > 0) {
        lines.push({
          index: lines.length + 1,
          kind: 'blank',
          originalText: '',
        });
        lastWasBlank = true;
      }
      continue;
    }

    const sectionLabel = extractSectionHeaderLabel(trimmed);
    if (sectionLabel) {
      currentSection = sectionLabel;
      lines.push({
        index: lines.length + 1,
        kind: 'section',
        sectionName: sectionLabel,
        originalText: `[${sectionLabel}]`,
      });
      lastWasBlank = false;
      continue;
    }

    lines.push({
      index: lines.length + 1,
      kind: 'lyric',
      sectionName: currentSection,
      originalText: trimmed,
      status: 'pending',
    });
    lastWasBlank = false;
  }

  // Trim trailing blank line
  while (lines.length > 0 && lines[lines.length - 1].kind === 'blank') {
    lines.pop();
  }

  return {
    lines: lines.map((line, idx) => ({ ...line, index: idx + 1 })),
  };
}

/**
 * Unified entry point to parse plain text, LRC, SRT, or YouTube-fetched SRT lyrics.
 */
export function parseSongInput(
  raw: string,
  options?: { fileName?: string; forcedFormat?: SongInputFormat }
): {
  format: SongInputFormat;
  lines: SongLine[];
  lyricLineCount: number;
  detectedLanguage: string;
  title?: string;
  artist?: string;
  error?: string;
} {
  const cleanedRaw = stripBom(raw);
  const resolvedFormat: SongInputFormat =
    options?.forcedFormat || detectSongInputFormat(cleanedRaw, options?.fileName);

  if (!cleanedRaw.trim()) {
    return {
      format: resolvedFormat,
      lines: [],
      lyricLineCount: 0,
      detectedLanguage: 'en',
      error: 'Please enter or upload song lyrics first.',
    };
  }

  let lines: SongLine[] = [];
  let title: string | undefined;
  let artist: string | undefined;
  let error: string | undefined;

  if (resolvedFormat === 'lrc') {
    const parsed = parseLrcLyrics(cleanedRaw);
    lines = parsed.lines;
    title = parsed.title;
    artist = parsed.artist;
    if (lines.length === 0) {
      error = 'No timed lyrics lines were found in this LRC file.';
    }
  } else if (resolvedFormat === 'srt' || resolvedFormat === 'youtube') {
    const parsed = parseSrtLyrics(cleanedRaw, options?.fileName);
    lines = parsed.lines;
    if (!parsed.isValid) {
      error = parsed.error || 'Could not parse SRT timestamps.';
    }
  } else {
    const parsed = parsePlainLyrics(cleanedRaw);
    lines = parsed.lines;
  }

  const lyricLines = lines.filter((l) => l.kind === 'lyric');
  const sampleText = lyricLines
    .slice(0, 40)
    .map((l) => l.originalText)
    .join('\n');
  const detectedLanguage = sampleText
    ? detectLanguageFromText(sampleText).code
    : 'en';

  return {
    format: resolvedFormat,
    lines,
    lyricLineCount: lyricLines.length,
    detectedLanguage,
    title,
    artist,
    error,
  };
}
