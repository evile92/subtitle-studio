import type { SongJob, SongLine } from '@/types/song';
import {
  applyArabicRtlBidiFix,
  normalizeArabicDigitsToWestern,
} from '@/lib/translation/arabic-engine';
import { msToLrcTimestamp } from './parser';

function msToSrtTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const millis = safe % 1000;
  const totalSeconds = Math.floor(safe / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

function getDisplayTranslation(line: SongLine): string {
  return (line.translatedText ?? '').trim() || line.originalText;
}

/**
 * Formats a translated song as clean plain text (.txt), preserving section headers
 * and blank stanza dividers.
 */
export function formatSongAsText(
  job: SongJob,
  mode: 'translated' | 'bilingual',
  options?: { includeExplanations?: boolean }
): string {
  const includeExplanations = Boolean(options?.includeExplanations);
  const out: string[] = [];

  for (const line of job.lines) {
    if (line.kind === 'blank') {
      out.push('');
      continue;
    }

    if (line.kind === 'section') {
      out.push(line.originalText);
      continue;
    }

    const translated = getDisplayTranslation(line);
    if (mode === 'bilingual') {
      out.push(line.originalText);
      out.push(translated);
    } else {
      out.push(translated);
    }

    if (includeExplanations && line.explanation?.trim()) {
      out.push(`  (${line.explanation.trim()})`);
    }
  }

  return out.join('\n').trim();
}

/**
 * Formats a timed song job back into standard .LRC format, preserving metadata
 * tags ([ti:], [ar:]) and original or synthesized [mm:ss.xx] timestamps.
 */
export function formatSongAsLrc(
  job: SongJob,
  mode: 'translated' | 'bilingual'
): string {
  const out: string[] = [];

  if (job.title?.trim()) {
    out.push(`[ti:${job.title.trim()}]`);
  }
  if (job.artist?.trim()) {
    out.push(`[ar:${job.artist.trim()}]`);
  }

  const timedLyrics = job.lines.filter(
    (line) => line.kind === 'lyric' && typeof line.startMs === 'number'
  );

  for (const line of timedLyrics) {
    const tag = line.lrcTag || msToLrcTimestamp(line.startMs ?? 0);
    const translated = getDisplayTranslation(line);
    if (mode === 'bilingual') {
      out.push(`${tag}${line.originalText} / ${translated}`);
    } else {
      out.push(`${tag}${translated}`);
    }
  }

  return out.join('\n').trim();
}

/**
 * Formats a timed song job into valid .SRT format.
 * Reuses original SRT timestamps when present, or synthesizes valid timestamps
 * from LRC/ms timings. Applies Arabic RTL BiDi marks and Western digits for Arabic output.
 */
export function formatSongAsSrt(
  job: SongJob,
  mode: 'translated' | 'bilingual'
): string {
  const isArabic = job.targetLanguage.toLowerCase() === 'ar';
  const timedLyrics = job.lines.filter(
    (line) =>
      line.kind === 'lyric' &&
      (Boolean(line.srtStart && line.srtEnd) || typeof line.startMs === 'number')
  );

  const blocks: string[] = [];

  for (let i = 0; i < timedLyrics.length; i++) {
    const line = timedLyrics[i];
    const next = timedLyrics[i + 1];

    let startStr: string;
    let endStr: string;

    if (line.srtStart && line.srtEnd) {
      startStr = line.srtStart;
      endStr = line.srtEnd;
    } else {
      const startMs = Math.max(0, Math.round(line.startMs ?? 0));
      let endMs: number;
      if (typeof line.endMs === 'number' && line.endMs > startMs) {
        endMs = Math.round(line.endMs);
      } else if (next && typeof next.startMs === 'number' && next.startMs > startMs) {
        endMs = Math.round(next.startMs);
      } else {
        endMs = startMs + 4000;
      }
      startStr = msToSrtTimestamp(startMs);
      endStr = msToSrtTimestamp(endMs);
    }

    let translated = getDisplayTranslation(line);
    if (isArabic) {
      translated = applyArabicRtlBidiFix(normalizeArabicDigitsToWestern(translated));
    }

    const body =
      mode === 'bilingual' ? `${line.originalText}\n${translated}` : translated;

    blocks.push(`${i + 1}\n${startStr} --> ${endStr}\n${body}`);
  }

  return blocks.join('\n\n').trim();
}

/**
 * Returns true if the song contains at least one timed lyric line (LRC/SRT/YouTube).
 */
export function hasSongTimestamps(lines: SongLine[]): boolean {
  return lines.some(
    (line) =>
      line.kind === 'lyric' &&
      (typeof line.startMs === 'number' || Boolean(line.srtStart))
  );
}
