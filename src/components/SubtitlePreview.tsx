'use client';

import React, { useEffect, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  MonitorPlay,
  Type,
  Eye,
  Clock,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { SubtitleEntry } from '@/types/subtitle';
import { isRtlLanguage } from '@/lib/languages';
import { stripFormattingTags } from '@/lib/srt/parser';

interface SubtitlePreviewProps {
  entries: SubtitleEntry[];
  sourceLanguage?: string;
  targetLanguage: string;
  selectedSequence: number;
  onSelectSequence: (seq: number) => void;
}

/**
 * Safely renders inline SRT formatting tags (`<i>`, `<b>`, `<u>`) and line breaks
 * inside the cinema subtitle preview overlay without dangerouslySetInnerHTML.
 */
function renderFormattedSubtitleLine(text: string): React.ReactNode {
  const cleanedAss = text.replace(/\{\\[^}]+\}/g, '');
  const lines = cleanedAss.split(/\r?\n/);

  return lines.map((line, lineIdx) => {
    const isItalic = /<i>/i.test(line);
    const isBold = /<b>/i.test(line);
    const isUnderline = /<u>/i.test(line);
    const plain = line.replace(/<\/?[a-zA-Z][^>]*>/g, '');

    return (
      <React.Fragment key={lineIdx}>
        {lineIdx > 0 && <br />}
        <span
          className={`${isItalic ? 'italic' : ''} ${isBold ? 'font-bold' : ''} ${
            isUnderline ? 'underline' : ''
          }`}
        >
          {plain}
        </span>
      </React.Fragment>
    );
  });
}

export function SubtitlePreview({
  entries,
  sourceLanguage,
  targetLanguage,
  selectedSequence,
  onSelectSequence,
}: SubtitlePreviewProps) {
  const { t } = useApp();
  const [isPlaying, setIsPlaying] = useState(false);
  const [showOriginalBelow, setShowOriginalBelow] = useState(true);
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>('md');

  const currentIndex = Math.max(
    0,
    entries.findIndex((e) => e.sequence === selectedSequence)
  );
  const currentEntry = entries[currentIndex] || entries[0];
  const isTargetRtl = isRtlLanguage(targetLanguage);
  const isSourceRtl = sourceLanguage ? isRtlLanguage(sourceLanguage) : false;

  // Simulated playback timer advancing through entries
  useEffect(() => {
    if (!isPlaying || !currentEntry) return;
    const durationMs = Math.max(
      1800,
      Math.min(5000, currentEntry.endMs - currentEntry.startMs || 2500)
    );

    const timer = setTimeout(() => {
      if (currentIndex + 1 < entries.length) {
        onSelectSequence(entries[currentIndex + 1].sequence);
      } else {
        setIsPlaying(false);
      }
    }, durationMs);

    return () => clearTimeout(timer);
  }, [isPlaying, currentIndex, currentEntry, entries, onSelectSequence]);

  if (!currentEntry) return null;

  const durationSec = Math.max(
    0.5,
    (currentEntry.endMs - currentEntry.startMs) / 1000
  );
  const cleanTrans = stripFormattingTags(
    currentEntry.translatedText || currentEntry.originalText
  );
  const cps = Math.round(cleanTrans.length / durationSec);

  const fontSizeClass =
    fontSize === 'sm'
      ? 'text-base sm:text-lg'
      : fontSize === 'lg'
        ? 'text-xl sm:text-3xl'
        : 'text-lg sm:text-2xl';

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <MonitorPlay className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            <span>{t.workspace.preview.title}</span>
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t.workspace.preview.subtitle}
          </p>
        </div>

        {/* Preview Controls: Dual Sub Toggle & Font Size */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowOriginalBelow(!showOriginalBelow)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 border transition-colors ${
              showOriginalBelow
                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
            }`}
          >
            <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{t.workspace.preview.showOriginalSub}</span>
          </button>

          <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-md border border-zinc-200 dark:border-zinc-700">
            <Type className="w-3.5 h-3.5 text-zinc-400 ms-1.5 me-1" strokeWidth={1.75} />
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setFontSize(sz)}
                className={`px-2 py-0.5 rounded text-xs font-semibold uppercase transition-colors ${
                  fontSize === sz
                    ? 'bg-white dark:bg-zinc-900 text-sky-600 dark:text-sky-400 shadow-2xs'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 16:9 Cinema Viewport */}
      <div className="relative w-full aspect-video max-h-[380px] rounded-lg overflow-hidden bg-zinc-950 border border-zinc-800 flex flex-col justify-between p-4 sm:p-7 select-none">
        {/* Top Cinema HUD Bar */}
        <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-zinc-400 z-10">
          <div className="flex items-center gap-2 bg-black/75 px-2.5 py-1 rounded-md border border-white/10">
            <bdi dir="ltr" className="text-sky-400 font-bold">
              #{currentEntry.sequence}
            </bdi>
            <span>•</span>
            <Clock className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
            <bdi dir="ltr">
              {currentEntry.startTime} → {currentEntry.endTime}
            </bdi>
          </div>

          <div
            className={`px-2.5 py-1 rounded-md border ${
              cps > 22
                ? 'bg-amber-950/75 border-amber-700/60 text-amber-300'
                : 'bg-black/75 border-white/10 text-emerald-400'
            }`}
          >
            {t.workspace.preview.cpsLabel}:{' '}
            <bdi dir="ltr">
              {cps} CPS ({durationSec.toFixed(1)}s)
            </bdi>
          </div>
        </div>

        {/* Minimalist Cinema Frame Safe-Area Guides */}
        <div className="my-auto flex items-center justify-center pointer-events-none">
          <div className="w-12 h-px bg-zinc-800/80" />
        </div>

        {/* Bottom Subtitle Overlay Box */}
        <div className="w-full flex flex-col items-center justify-end text-center z-10 space-y-2 pb-1">
          <div
            dir={isTargetRtl ? 'rtl' : 'ltr'}
            className={`max-w-[90%] sm:max-w-[82%] px-4 py-2 rounded-md bg-black/85 text-white font-medium tracking-wide leading-relaxed border border-white/10 ${fontSizeClass}`}
            style={{
              textShadow: '0 2px 4px rgba(0,0,0,0.9)',
            }}
          >
            {renderFormattedSubtitleLine(
              currentEntry.translatedText || currentEntry.originalText
            )}
          </div>

          {showOriginalBelow && (
            <div
              dir={sourceLanguage ? (isSourceRtl ? 'rtl' : 'ltr') : 'auto'}
              className="max-w-[85%] px-3 py-1 rounded-md bg-black/70 text-zinc-300 text-xs sm:text-sm leading-snug"
            >
              {renderFormattedSubtitleLine(currentEntry.originalText)}
            </div>
          )}
        </div>
      </div>

      {/* Transport Scrubber & Playback Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (currentIndex > 0) {
                onSelectSequence(entries[currentIndex - 1].sequence);
              }
            }}
            disabled={currentIndex <= 0}
            className="p-2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 transition-colors"
            title={t.workspace.preview.prev}
          >
            <SkipBack className="w-4 h-4" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            className="px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{t.workspace.preview.pause}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{t.workspace.preview.play}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (currentIndex + 1 < entries.length) {
                onSelectSequence(entries[currentIndex + 1].sequence);
              }
            }}
            disabled={currentIndex >= entries.length - 1}
            className="p-2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 transition-colors"
            title={t.workspace.preview.next}
          >
            <SkipForward className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrubber Slider */}
        <div className="flex-1 w-full flex items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-zinc-500">
            #{entries[0]?.sequence || 1}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, entries.length - 1)}
            value={currentIndex}
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (entries[idx]) {
                onSelectSequence(entries[idx].sequence);
              }
            }}
            className="flex-1 accent-sky-600 dark:accent-sky-500"
          />
          <span className="text-xs font-mono tabular-nums text-zinc-500">
            #{entries[entries.length - 1]?.sequence || entries.length}
          </span>
        </div>
      </div>
    </div>
  );
}
