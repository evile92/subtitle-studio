'use client';

import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Music,
  FileText,
  Upload,
  Link2,
  Wand2,
  RefreshCw,
  BookOpen,
  Download,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Trash2,
  History,
  KeyRound,
  AlertCircle,
  Loader2,
  RotateCcw,
  Plus,
  Columns2,
  Rows2,
  Info,
  X,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { ServerAIConfigState } from '@/lib/ai/types';
import type { ArabicDialect } from '@/types/subtitle';
import type {
  SongInputFormat,
  SongJob,
  SongLine,
  SongPreferencesConfig,
  SongTranslationStyle,
} from '@/types/song';
import { isRtlLanguage } from '@/lib/languages';
import { getActiveUserClientAIConfig } from '@/lib/storage/client-config';
import {
  deleteSongJob,
  getServerSongJobsSnapshot,
  getSongJobsSnapshot,
  saveSongJob,
  subscribeSongJobs,
} from '@/lib/storage/client-song-store';
import { msToLrcTimestamp, parseSongInput } from '@/lib/songs/parser';
import {
  formatSongAsLrc,
  formatSongAsSrt,
  formatSongAsText,
  hasSongTimestamps,
} from '@/lib/songs/formatter';
import { extractYouTubeVideoId } from '@/lib/srt/youtube';
import { LanguageSelectors } from '@/components/LanguageSelectors';

type InputTab = 'paste' | 'upload' | 'youtube';

interface SongTranslatorViewProps {
  aiConfig: ServerAIConfigState | null;
  onOpenSettings: () => void;
}

const SAMPLE_SONG_TITLE = 'Paper Boats After Rain';
const SAMPLE_SONG_ARTIST = 'Demo Song';
const SAMPLE_SONG_LYRICS = `[Verse 1]
We built our castles on the edge of the tide
Painted our promises over the rust
I kept a suitcase of words I would hide
Waiting for thunder to turn into dust

[Chorus]
Still we chase the neon down the empty street
Holding on to echoes we can never keep
If the night is heavy, let the morning break
Every bridge we burned is still a road to take

[Verse 2]
You read the silence like an open letter
Swore you could carry the weight of the sky
Time doesn't heal when you never let better
Find all the rooms where the shadows still lie

[Chorus]
Still we chase the neon down the empty street
Holding on to echoes we can never keep
If the night is heavy, let the morning break
Every bridge we burned is still a road to take`;

function slugifyFileName(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return cleaned || 'translated_song';
}

function triggerDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function createSongId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `song_${crypto.randomUUID()}`;
  }
  return `song_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface RegenState {
  lineIndex: number;
  direction: string;
  isLoading: boolean;
  error?: string;
  primary?: string;
  alternatives: string[];
  explanation?: string;
}

export function SongTranslatorView({
  aiConfig,
  onOpenSettings,
}: SongTranslatorViewProps) {
  const { uiLang, t } = useApp();
  const s = t.songs;

  const savedSongs = useSyncExternalStore(
    subscribeSongJobs,
    getSongJobsSnapshot,
    getServerSongJobsSnapshot
  );

  // Input state
  const [inputTab, setInputTab] = useState<InputTab>('paste');
  const [rawLyrics, setRawLyrics] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | undefined>(undefined);
  const [forcedFormat, setForcedFormat] = useState<SongInputFormat | undefined>(undefined);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // YouTube fetch state
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isFetchingYouTube, setIsFetchingYouTube] = useState(false);
  const [youtubeMessage, setYoutubeMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Language & Song Preferences state
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('ar');
  const [arabicDialect, setArabicDialect] = useState<ArabicDialect>('msa');
  const [preferences, setPreferences] = useState<SongPreferencesConfig>({
    style: 'poetic_balanced',
    includeExplanations: false, // OFF by default per user choice
    preserveProfanity: true,
    unifyRefrains: true,
    customInstructions: '',
  });
  const [showCustomInstructions, setShowCustomInstructions] = useState(false);

  // Pipeline state
  const [activeJob, setActiveJob] = useState<SongJob | null>(null);
  const [pipelineStage, setPipelineStage] = useState<
    null | 'analyzing' | 'translating' | 'proofreading'
  >(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Editor & History UI state
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [analysisExpanded, setAnalysisExpanded] = useState(true);
  const [showNotes, setShowNotes] = useState(true);
  const [editorLayout, setEditorLayout] = useState<'side' | 'stacked'>('side');
  const [copiedMode, setCopiedMode] = useState<'none' | 'translated' | 'bilingual'>('none');
  const [isProofreadingAgain, setIsProofreadingAgain] = useState(false);
  const [proofreadNotice, setProofreadNotice] = useState<string | null>(null);
  const [regenState, setRegenState] = useState<RegenState | null>(null);

  const parsedPreview = useMemo(() => {
    if (!rawLyrics.trim()) return null;
    return parseSongInput(rawLyrics, {
      fileName: uploadedFileName,
      forcedFormat,
    });
  }, [rawLyrics, uploadedFileName, forcedFormat]);

  const isKeyExplicitlyMissing = Boolean(aiConfig && !aiConfig.isConfigured);
  const hasTimedLines = useMemo(
    () => (activeJob ? hasSongTimestamps(activeJob.lines) : false),
    [activeJob]
  );
  const hasAnyExplanations = useMemo(
    () =>
      Boolean(
        activeJob?.lines.some((l) => l.kind === 'lyric' && l.explanation?.trim())
      ),
    [activeJob]
  );

  const sourceDir = activeJob
    ? isRtlLanguage(activeJob.detectedSourceLanguage || activeJob.sourceLanguage)
      ? 'rtl'
      : 'ltr'
    : 'ltr';
  const targetDir = activeJob
    ? isRtlLanguage(activeJob.targetLanguage)
      ? 'rtl'
      : 'ltr'
    : 'rtl';
  const putTranslationOnLeft = sourceDir === 'rtl' && targetDir === 'ltr';

  const handleLoadSample = () => {
    setInputTab('paste');
    setForcedFormat('plain');
    setUploadedFileName(undefined);
    setRawLyrics(SAMPLE_SONG_LYRICS);
    setSongTitle(SAMPLE_SONG_TITLE);
    setSongArtist(SAMPLE_SONG_ARTIST);
    setYoutubeMessage(null);
    setPipelineError(null);
  };

  const handleFileLoad = async (file: File) => {
    setPipelineError(null);
    setYoutubeMessage(null);
    try {
      const text = await file.text();
      const parsed = parseSongInput(text, { fileName: file.name });
      setUploadedFileName(file.name);
      setForcedFormat(parsed.format);
      setRawLyrics(text);
      if (parsed.title) setSongTitle(parsed.title);
      else if (!songTitle.trim()) {
        setSongTitle(file.name.replace(/\.(lrc|srt|txt)$/i, ''));
      }
      if (parsed.artist) setSongArtist(parsed.artist);
    } catch {
      setPipelineError(
        uiLang === 'ar'
          ? 'تعذرت قراءة الملف. تأكد من أنه ملف نصي أو LRC أو SRT صالح.'
          : 'Could not read this file. Make sure it is a valid .lrc, .srt, or .txt file.'
      );
    }
  };

  const handleFetchYouTube = async () => {
    setYoutubeMessage(null);
    setPipelineError(null);

    const videoId = extractYouTubeVideoId(youtubeUrl);
    if (!videoId) {
      setYoutubeMessage({
        type: 'error',
        text:
          uiLang === 'ar'
            ? 'رابط يوتيوب غير صالح. تأكد من نسخ الرابط كاملاً.'
            : 'Invalid YouTube URL. Please paste a valid video link.',
      });
      return;
    }

    setIsFetchingYouTube(true);
    try {
      const res = await fetch('/api/youtube/captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: youtubeUrl.trim(),
          preferredLang: sourceLanguage === 'auto' ? 'en' : sourceLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.srtContent) {
        setYoutubeMessage({
          type: 'error',
          text: data?.message || s.youtubeFallbackHint,
        });
        return;
      }

      setForcedFormat('youtube');
      setUploadedFileName(`${videoId}.srt`);
      setRawLyrics(data.srtContent);
      if (data.title) setSongTitle(data.title);
      setYoutubeMessage({
        type: 'success',
        text: s.youtubeLoaded,
      });
    } catch {
      setYoutubeMessage({
        type: 'error',
        text: s.youtubeFallbackHint,
      });
    } finally {
      setIsFetchingYouTube(false);
    }
  };

  const handleCancelPipeline = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setPipelineStage(null);
  };

  const handleStartTranslation = async () => {
    if (!parsedPreview || parsedPreview.lyricLineCount === 0 || parsedPreview.error) {
      setPipelineError(
        parsedPreview?.error ||
          (uiLang === 'ar'
            ? 'أدخل كلمات الأغنية أولاً قبل البدء.'
            : 'Please enter or upload song lyrics first.')
      );
      return;
    }

    if (isKeyExplicitlyMissing) {
      onOpenSettings();
      return;
    }

    setPipelineError(null);
    setProofreadNotice(null);
    setRegenState(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const userAIConfig = getActiveUserClientAIConfig();
    const effectiveSourceLang =
      sourceLanguage === 'auto' ? parsedPreview.detectedLanguage : sourceLanguage;
    const now = new Date().toISOString();

    const baseJob: SongJob = {
      id: createSongId(),
      title: songTitle.trim() || parsedPreview.title || (uiLang === 'ar' ? 'أغنية بدون عنوان' : 'Untitled Song'),
      artist: songArtist.trim() || parsedPreview.artist || undefined,
      fileName: uploadedFileName,
      inputFormat: parsedPreview.format,
      sourceLanguage,
      detectedSourceLanguage: parsedPreview.detectedLanguage,
      targetLanguage,
      arabicDialect,
      preferences: { ...preferences },
      lines: parsedPreview.lines,
      lyricLineCount: parsedPreview.lyricLineCount,
      status: 'analyzing',
      createdAt: now,
      updatedAt: now,
    };

    try {
      // Stage 1: Full-song poetic & cultural analysis
      setPipelineStage('analyzing');
      const analyzeRes = await fetch('/api/songs/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          lines: baseJob.lines,
          title: baseJob.title,
          artist: baseJob.artist,
          sourceLanguage: effectiveSourceLang,
          targetLanguage,
          arabicDialect,
          preferences: baseJob.preferences,
          userAIConfig,
        }),
      });
      const analyzeData = await analyzeRes.json();
      if (!analyzeRes.ok) {
        throw new Error(analyzeData?.error || 'Song analysis failed.');
      }

      const contextProfile = analyzeData.contextProfile;
      let providerUsed: string = analyzeData.provider || '';
      let modelUsed: string = analyzeData.model || '';

      // Stage 2: Full-context lyric translation
      setPipelineStage('translating');
      const translateRes = await fetch('/api/songs/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          lines: baseJob.lines,
          contextProfile,
          sourceLanguage: effectiveSourceLang,
          targetLanguage,
          arabicDialect,
          preferences: baseJob.preferences,
          userAIConfig,
        }),
      });
      const translateData = await translateRes.json();
      if (!translateRes.ok) {
        throw new Error(translateData?.error || 'Song translation failed.');
      }

      let finalLines: SongLine[] = translateData.lines;
      providerUsed = translateData.provider || providerUsed;
      modelUsed = translateData.model || modelUsed;

      // Stage 3: Targeted proofread & refrain consistency pass
      setPipelineStage('proofreading');
      try {
        const proofreadRes = await fetch('/api/songs/proofread', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            lines: finalLines,
            contextProfile,
            sourceLanguage: effectiveSourceLang,
            targetLanguage,
            arabicDialect,
            preferences: baseJob.preferences,
            userAIConfig,
          }),
        });
        if (proofreadRes.ok) {
          const proofreadData = await proofreadRes.json();
          if (Array.isArray(proofreadData.lines)) {
            finalLines = proofreadData.lines;
          }
          if (typeof proofreadData.fixesApplied === 'number' && proofreadData.fixesApplied > 0) {
            setProofreadNotice(
              `${s.actions.proofreadDone} (${proofreadData.fixesApplied} ${s.actions.fixesApplied})`
            );
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        // Proofread is a non-fatal polish pass; keep translated lines if it fails transiently
      }

      const completedJob: SongJob = {
        ...baseJob,
        contextProfile,
        lines: finalLines,
        status: 'completed',
        providerUsed: providerUsed || undefined,
        modelUsed: modelUsed || undefined,
        updatedAt: new Date().toISOString(),
      };

      setActiveJob(completedJob);
      saveSongJob(completedJob);
      setShowNotes(completedJob.preferences.includeExplanations);
      setShowHistoryPanel(false);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setPipelineError(
        err instanceof Error
          ? err.message
          : uiLang === 'ar'
            ? 'حدث خطأ أثناء ترجمة الأغنية.'
            : 'An error occurred while translating this song.'
      );
    } finally {
      abortControllerRef.current = null;
      setPipelineStage(null);
    }
  };

  const updateActiveJob = (updater: (job: SongJob) => SongJob) => {
    setActiveJob((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveSongJob(next);
      return next;
    });
  };

  const handleLineEdit = (lineIndex: number, newText: string) => {
    updateActiveJob((job) => ({
      ...job,
      lines: job.lines.map((line) =>
        line.index === lineIndex
          ? {
              ...line,
              translatedText: newText,
              isEditedByUser: true,
              status: 'edited',
            }
          : line
      ),
    }));
  };

  const handleRestoreLine = (lineIndex: number) => {
    updateActiveJob((job) => ({
      ...job,
      lines: job.lines.map((line) =>
        line.index === lineIndex && line.aiTranslatedText !== undefined
          ? {
              ...line,
              translatedText: line.aiTranslatedText,
              isEditedByUser: false,
              status: 'translated',
            }
          : line
      ),
    }));
  };

  const handleRunProofreadAgain = async () => {
    if (!activeJob || isProofreadingAgain) return;
    setIsProofreadingAgain(true);
    setProofreadNotice(null);
    try {
      const effectiveSourceLang =
        activeJob.sourceLanguage === 'auto'
          ? activeJob.detectedSourceLanguage || 'en'
          : activeJob.sourceLanguage;
      const res = await fetch('/api/songs/proofread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lines: activeJob.lines,
          contextProfile: activeJob.contextProfile,
          sourceLanguage: effectiveSourceLang,
          targetLanguage: activeJob.targetLanguage,
          arabicDialect: activeJob.arabicDialect,
          preferences: activeJob.preferences,
          userAIConfig: getActiveUserClientAIConfig(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Proofread failed.');
      }
      if (Array.isArray(data.lines)) {
        updateActiveJob((job) => ({ ...job, lines: data.lines }));
      }
      setProofreadNotice(
        `${s.actions.proofreadDone} (${data.fixesApplied ?? 0} ${s.actions.fixesApplied})`
      );
    } catch (err) {
      setProofreadNotice(
        err instanceof Error ? err.message : 'Proofread failed.'
      );
    } finally {
      setIsProofreadingAgain(false);
    }
  };

  const handleOpenRegen = (lineIndex: number) => {
    if (regenState?.lineIndex === lineIndex) {
      setRegenState(null);
      return;
    }
    setRegenState({
      lineIndex,
      direction: '',
      isLoading: false,
      alternatives: [],
    });
  };

  const handleExecuteRegen = async (line: SongLine, directionOverride?: string) => {
    if (!activeJob) return;
    const directive = (directionOverride ?? regenState?.direction ?? '').trim();
    setRegenState({
      lineIndex: line.index,
      direction: directive,
      isLoading: true,
      alternatives: [],
    });

    try {
      const lyricLines = activeJob.lines.filter((l) => l.kind === 'lyric');
      const pos = lyricLines.findIndex((l) => l.index === line.index);
      const surroundingLines = lyricLines.slice(Math.max(0, pos - 3), pos + 4);
      const effectiveSourceLang =
        activeJob.sourceLanguage === 'auto'
          ? activeJob.detectedSourceLanguage || 'en'
          : activeJob.sourceLanguage;

      const res = await fetch('/api/songs/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetLine: line,
          surroundingLines,
          contextProfile: activeJob.contextProfile,
          sourceLanguage: effectiveSourceLang,
          targetLanguage: activeJob.targetLanguage,
          arabicDialect: activeJob.arabicDialect,
          preferences: activeJob.preferences,
          customDirective: directive || undefined,
          userAIConfig: getActiveUserClientAIConfig(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not rephrase line.');
      }

      setRegenState({
        lineIndex: line.index,
        direction: directive,
        isLoading: false,
        primary: data.translatedText,
        alternatives: Array.isArray(data.alternatives) ? data.alternatives : [],
        explanation: data.explanation,
      });
    } catch (err) {
      setRegenState({
        lineIndex: line.index,
        direction: directive,
        isLoading: false,
        alternatives: [],
        error: err instanceof Error ? err.message : 'Could not rephrase line.',
      });
    }
  };

  const handleApplyCandidate = (lineIndex: number, text: string, explanation?: string) => {
    updateActiveJob((job) => ({
      ...job,
      lines: job.lines.map((line) =>
        line.index === lineIndex
          ? {
              ...line,
              translatedText: text,
              isEditedByUser: true,
              status: 'edited',
              explanation: explanation || line.explanation,
            }
          : line
      ),
    }));
    setRegenState(null);
  };

  const handleCopy = async (mode: 'translated' | 'bilingual') => {
    if (!activeJob) return;
    const text = formatSongAsText(activeJob, mode, {
      includeExplanations: showNotes && activeJob.preferences.includeExplanations,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode('none'), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleExportTxt = (mode: 'translated' | 'bilingual') => {
    if (!activeJob) return;
    const base = slugifyFileName(activeJob.title);
    const content = formatSongAsText(activeJob, mode, {
      includeExplanations: showNotes && activeJob.preferences.includeExplanations,
    });
    triggerDownload(
      content,
      `${base}_${activeJob.targetLanguage}${mode === 'bilingual' ? '_bilingual' : ''}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const handleExportLrc = () => {
    if (!activeJob) return;
    const base = slugifyFileName(activeJob.title);
    triggerDownload(
      formatSongAsLrc(activeJob, 'translated'),
      `${base}_${activeJob.targetLanguage}.lrc`,
      'text/plain;charset=utf-8'
    );
  };

  const handleExportSrt = () => {
    if (!activeJob) return;
    const base = slugifyFileName(activeJob.title);
    triggerDownload(
      formatSongAsSrt(activeJob, 'translated'),
      `${base}_${activeJob.targetLanguage}.srt`,
      'application/x-subrip;charset=utf-8'
    );
  };

  const styleOptions: SongTranslationStyle[] = [
    'poetic_balanced',
    'faithful_meaning',
    'lyrical_rhythmic',
  ];

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-sky-500/10 border border-sky-500/20 flex items-center justify-center shrink-0">
              <Music className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 truncate">
              {s.title}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            {s.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {savedSongs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistoryPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium border transition-colors ${
                showHistoryPanel
                  ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <History className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{s.savedSongs}</span>
              <span className="tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                {savedSongs.length}
              </span>
            </button>
          )}

          {activeJob && (
            <button
              type="button"
              onClick={() => {
                setActiveJob(null);
                setRegenState(null);
                setProofreadNotice(null);
                setPipelineError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{s.newSong}</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved Songs Drawer */}
      {showHistoryPanel && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {s.history.title}
            </h2>
            <button
              type="button"
              onClick={() => setShowHistoryPanel(false)}
              className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
              aria-label="Close history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {savedSongs.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{s.history.empty}</p>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {savedSongs.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {item.title}
                      </span>
                      {item.artist && (
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          — {item.artist}
                        </span>
                      )}
                      <span className="text-[11px] uppercase font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                        {item.inputFormat}
                      </span>
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums flex items-center gap-2">
                      <span>
                        <bdi dir="ltr">
                          {(item.detectedSourceLanguage || item.sourceLanguage).toUpperCase()} →{' '}
                          {item.targetLanguage.toUpperCase()}
                        </bdi>
                      </span>
                      <span>•</span>
                      <span>
                        {item.lyricLineCount} {s.lyricLinesCount}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveJob(item);
                        setShowNotes(item.preferences.includeExplanations);
                        setShowHistoryPanel(false);
                        setRegenState(null);
                      }}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
                    >
                      {s.history.open}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteSongJob(item.id);
                        if (activeJob?.id === item.id) {
                          setActiveJob(null);
                        }
                      }}
                      className="p-1.5 rounded-md text-zinc-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title={s.history.delete}
                      aria-label={s.history.delete}
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SETUP & INPUT VIEW */}
      {!activeJob && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Primary Column: 3-Mode Song Input */}
          <div className="lg:col-span-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4">
            {/* Segmented Tab Bar */}
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setInputTab('paste')}
                className={`flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors ${
                  inputTab === 'paste'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{s.tabs.paste}</span>
              </button>
              <button
                type="button"
                onClick={() => setInputTab('upload')}
                className={`flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors ${
                  inputTab === 'upload'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Upload className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{s.tabs.upload}</span>
              </button>
              <button
                type="button"
                onClick={() => setInputTab('youtube')}
                className={`flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors ${
                  inputTab === 'youtube'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Link2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{s.tabs.youtube}</span>
              </button>
            </div>

            {/* Tab 1: Paste Lyrics */}
            {inputTab === 'paste' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <Music className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{s.loadSample}</span>
                  </button>
                  {rawLyrics.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawLyrics('');
                        setUploadedFileName(undefined);
                        setForcedFormat(undefined);
                      }}
                      className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                    >
                      {t.upload.clearButton}
                    </button>
                  )}
                </div>
                <textarea
                  value={rawLyrics}
                  onChange={(e) => {
                    setRawLyrics(e.target.value);
                    setForcedFormat(undefined);
                  }}
                  placeholder={s.pastePlaceholder}
                  rows={12}
                  dir={rawLyrics.trim() ? 'auto' : uiLang === 'ar' ? 'rtl' : 'ltr'}
                  className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 leading-relaxed resize-y"
                />
              </div>
            )}

            {/* Tab 2: Upload .LRC / .SRT / .TXT */}
            {inputTab === 'upload' && (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".lrc,.srt,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileLoad(file);
                    e.target.value = '';
                  }}
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleFileLoad(file);
                  }}
                  className={`rounded-lg border border-dashed p-8 text-center transition-colors ${
                    isDragging
                      ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/20'
                      : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/50'
                  }`}
                >
                  <Upload
                    className="w-7 h-7 mx-auto text-zinc-400 dark:text-zinc-500 mb-3"
                    strokeWidth={1.5}
                  />
                  <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    {s.dropTitle}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    {s.dropSubtitle}
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs sm:text-sm font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 transition-colors"
                  >
                    <Upload className="w-4 h-4" strokeWidth={1.75} />
                    <span>{uploadedFileName ? s.changeFile : s.selectFile}</span>
                  </button>
                  {uploadedFileName && (
                    <div className="mt-3 text-xs font-mono text-zinc-600 dark:text-zinc-300">
                      <bdi dir="ltr">{uploadedFileName}</bdi>
                    </div>
                  )}
                </div>
                {rawLyrics.trim() && (
                  <textarea
                    value={rawLyrics}
                    onChange={(e) => setRawLyrics(e.target.value)}
                    rows={7}
                    dir="auto"
                    className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                )}
              </div>
            )}

            {/* Tab 3: YouTube URL */}
            {inputTab === 'youtube' && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder={s.youtubePlaceholder}
                    className="flex-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                  />
                  <button
                    type="button"
                    disabled={isFetchingYouTube || !youtubeUrl.trim()}
                    onClick={handleFetchYouTube}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors shrink-0"
                  >
                    {isFetchingYouTube ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{s.fetchingLyrics}</span>
                      </>
                    ) : (
                      <span>{s.fetchLyrics}</span>
                    )}
                  </button>
                </div>

                {youtubeMessage && (
                  <div
                    className={`rounded-md border px-3 py-2 text-xs flex items-start gap-2 ${
                      youtubeMessage.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    <Info className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>{youtubeMessage.text}</span>
                  </div>
                )}

                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {s.youtubeFallbackHint}
                </p>

                {rawLyrics.trim() && (
                  <textarea
                    value={rawLyrics}
                    onChange={(e) => setRawLyrics(e.target.value)}
                    rows={8}
                    dir="auto"
                    className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                )}
              </div>
            )}

            {/* Optional Metadata Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  {s.metaTitleLabel}
                </label>
                <input
                  type="text"
                  value={songTitle}
                  onChange={(e) => setSongTitle(e.target.value)}
                  placeholder={s.metaTitlePlaceholder}
                  className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  {s.metaArtistLabel}
                </label>
                <input
                  type="text"
                  value={songArtist}
                  onChange={(e) => setSongArtist(e.target.value)}
                  placeholder={s.metaArtistPlaceholder}
                  className="w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                />
              </div>
            </div>

            {/* Parsed Stats Strip */}
            {parsedPreview && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700">
                  <span>{s.detectedFormat}:</span>
                  <span className="font-mono uppercase font-semibold">{parsedPreview.format}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 tabular-nums">
                  <span>{s.lyricLinesCount}:</span>
                  <span className="font-semibold">{parsedPreview.lyricLineCount}</span>
                </span>
                {hasSongTimestamps(parsedPreview.lines) && (
                  <span className="inline-flex items-center px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 font-medium">
                    {s.timedBadge}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Secondary Column: Languages, Style & Action */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4">
              <LanguageSelectors
                sourceLanguage={sourceLanguage}
                onChangeSourceLanguage={setSourceLanguage}
                detectedLanguage={parsedPreview?.detectedLanguage}
                targetLanguage={targetLanguage}
                onChangeTargetLanguage={setTargetLanguage}
                arabicDialect={arabicDialect}
                onChangeArabicDialect={setArabicDialect}
              />
            </div>

            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-4">
              {/* Song Style Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  {s.styleLabel}
                </label>
                <div className="space-y-1.5">
                  {styleOptions.map((styleId) => {
                    const selected = preferences.style === styleId;
                    const info = s.styles[styleId];
                    return (
                      <button
                        key={styleId}
                        type="button"
                        onClick={() =>
                          setPreferences((prev) => ({ ...prev, style: styleId }))
                        }
                        className={`w-full text-start px-3 py-2.5 rounded-md border transition-colors ${
                          selected
                            ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-400 dark:border-sky-600'
                            : 'bg-zinc-50/60 dark:bg-zinc-950/40 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {info.title}
                        </div>
                        <div className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {info.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Toggles */}
              <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.includeExplanations}
                    onChange={(e) =>
                      setPreferences((prev) => ({
                        ...prev,
                        includeExplanations: e.target.checked,
                      }))
                    }
                    className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-sky-600 focus:ring-sky-500"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {s.toggles.explanationsTitle}
                    </span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      {s.toggles.explanationsDesc}
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.unifyRefrains}
                    onChange={(e) =>
                      setPreferences((prev) => ({
                        ...prev,
                        unifyRefrains: e.target.checked,
                      }))
                    }
                    className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-sky-600 focus:ring-sky-500"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {s.toggles.refrainsTitle}
                    </span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      {s.toggles.refrainsDesc}
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.preserveProfanity}
                    onChange={(e) =>
                      setPreferences((prev) => ({
                        ...prev,
                        preserveProfanity: e.target.checked,
                      }))
                    }
                    className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 text-sky-600 focus:ring-sky-500"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {s.toggles.profanityTitle}
                    </span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      {s.toggles.profanityDesc}
                    </span>
                  </span>
                </label>
              </div>

              {/* Optional Custom Instructions */}
              <div className="pt-1 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowCustomInstructions((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 py-1"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {s.customInstructionsLabel}
                  </span>
                  {showCustomInstructions ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                {showCustomInstructions && (
                  <textarea
                    value={preferences.customInstructions || ''}
                    onChange={(e) =>
                      setPreferences((prev) => ({
                        ...prev,
                        customInstructions: e.target.value,
                      }))
                    }
                    placeholder={s.customInstructionsPlaceholder}
                    rows={2}
                    className="mt-2 w-full rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                )}
              </div>

              {/* Error Alert */}
              {pipelineError && (
                <div className="rounded-md border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{pipelineError}</span>
                </div>
              )}

              {/* Live 3-Step Pipeline Indicator */}
              {pipelineStage && (
                <div className="rounded-md border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-3 space-y-2">
                  {(['analyzing', 'translating', 'proofreading'] as const).map((step, idx) => {
                    const order = ['analyzing', 'translating', 'proofreading'];
                    const activeIdx = order.indexOf(pipelineStage);
                    const done = idx < activeIdx;
                    const active = idx === activeIdx;
                    return (
                      <div key={step} className="flex items-center gap-2 text-xs">
                        {done ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : active ? (
                          <Loader2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 animate-spin shrink-0" />
                        ) : (
                          <span className="w-3.5 h-3.5 rounded-full border border-zinc-300 dark:border-zinc-700 shrink-0" />
                        )}
                        <span
                          className={
                            active
                              ? 'font-medium text-sky-800 dark:text-sky-200'
                              : done
                                ? 'text-zinc-600 dark:text-zinc-400'
                                : 'text-zinc-400 dark:text-zinc-500'
                          }
                        >
                          {s.stages[step]}
                        </span>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleCancelPipeline}
                    className="mt-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    {s.cancelButton}
                  </button>
                </div>
              )}

              {/* Primary CTA */}
              {parsedPreview && parsedPreview.lyricLineCount > 0 && isKeyExplicitlyMissing ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="w-full py-2.5 px-4 rounded-md text-sm font-semibold bg-amber-600 hover:bg-amber-700 text-white dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-zinc-950 flex items-center justify-center gap-2 transition-colors"
                >
                  <KeyRound className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{s.connectKeyButton}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    !parsedPreview ||
                    parsedPreview.lyricLineCount === 0 ||
                    Boolean(parsedPreview.error) ||
                    Boolean(pipelineStage)
                  }
                  onClick={handleStartTranslation}
                  className="w-full py-2.5 px-4 rounded-md text-sm font-semibold bg-sky-600 hover:bg-sky-700 disabled:opacity-45 disabled:pointer-events-none text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 flex items-center justify-center gap-2 transition-colors"
                >
                  {pipelineStage ? (
                    <>
                      <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                      <span>{s.stages[pipelineStage]}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 shrink-0 fill-current" />
                      <span>{s.translateButton}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* RESULT & INTERACTIVE SONG EDITOR VIEW */}
      {activeJob && (
        <div className="space-y-4">
          {/* Top Action Bar */}
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate">
                  {activeJob.title}
                </h2>
                {activeJob.artist && (
                  <span className="text-sm text-zinc-500 dark:text-zinc-400">
                    — {activeJob.artist}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                <span className="font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                  {activeJob.inputFormat}
                </span>
                <span>
                  {activeJob.lyricLineCount} {s.lyricLinesCount}
                </span>
                {activeJob.modelUsed && (
                  <>
                    <span>•</span>
                    <span className="font-mono">
                      <bdi dir="ltr">{activeJob.modelUsed}</bdi>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy('translated')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 transition-colors"
              >
                {copiedMode === 'translated' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
                <span>{copiedMode === 'translated' ? s.actions.copied : s.actions.copyTranslation}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopy('bilingual')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 transition-colors"
              >
                {copiedMode === 'bilingual' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
                <span>{copiedMode === 'bilingual' ? s.actions.copied : s.actions.copyBilingual}</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportTxt('translated')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{s.actions.exportTxt}</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportTxt('bilingual')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{s.actions.exportTxtBilingual}</span>
              </button>

              {hasTimedLines && (
                <>
                  <button
                    type="button"
                    onClick={handleExportLrc}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{s.actions.exportLrc}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSrt}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{s.actions.exportSrt}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Collapsible Song Meaning & Poetic Analysis Card */}
          {activeJob.contextProfile && (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <button
                type="button"
                onClick={() => setAnalysisExpanded((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-start hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                  <span>{s.analysisCard.title}</span>
                </span>
                {analysisExpanded ? (
                  <ChevronUp className="w-4 h-4 text-zinc-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-500" />
                )}
              </button>

              {analysisExpanded && (
                <div className="px-4 pb-4 pt-1 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                    <div className="rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {s.analysisCard.genre}
                      </div>
                      <div dir="auto" className="mt-1 text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {activeJob.contextProfile.detectedGenre}
                      </div>
                    </div>
                    <div className="rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {s.analysisCard.tone}
                      </div>
                      <div dir="auto" className="mt-1 text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {activeJob.contextProfile.emotionalTone}
                      </div>
                    </div>
                    <div className="rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3 md:col-span-2">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                        {s.analysisCard.speaker}
                      </div>
                      <div dir="auto" className="mt-1 text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {activeJob.contextProfile.speakerAndAddressee}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 p-3">
                    <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      {s.analysisCard.theme}
                    </div>
                    <p dir="auto" className="mt-1 text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                      {activeJob.contextProfile.themeAndStory}
                    </p>
                  </div>

                  {activeJob.contextProfile.metaphorsAndSlang.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        {s.analysisCard.metaphors}
                      </h3>
                      <div className="divide-y divide-zinc-200 dark:divide-zinc-800 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/60">
                        {activeJob.contextProfile.metaphorsAndSlang.map((m, idx) => (
                          <div key={idx} className="p-2.5 text-xs space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                <bdi dir={sourceDir}>&ldquo;{m.originalExpression}&rdquo;</bdi>
                              </span>
                              <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                                {m.type.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-zinc-600 dark:text-zinc-400">
                              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                {s.analysisCard.intendedMeaning}:
                              </span>{' '}
                              <bdi dir="auto">{m.intendedMeaning}</bdi>
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* View Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setEditorLayout('side')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    editorLayout === 'side'
                      ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-sky-400'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{s.actions.sideBySide}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorLayout('stacked')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                    editorLayout === 'stacked'
                      ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-sky-400'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  <Rows2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{s.actions.stacked}</span>
                </button>
              </div>

              {hasAnyExplanations && (
                <button
                  type="button"
                  onClick={() => setShowNotes((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  <Info className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{showNotes ? s.actions.hideNotes : s.actions.showNotes}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {proofreadNotice && (
                <span className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                  {proofreadNotice}
                </span>
              )}
              <button
                type="button"
                disabled={isProofreadingAgain}
                onClick={() => void handleRunProofreadAgain()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors"
              >
                {isProofreadingAgain ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                )}
                <span>
                  {isProofreadingAgain ? s.actions.proofreading : s.actions.rerunProofread}
                </span>
              </button>
            </div>
          </div>

          {/* Interactive Stanza-by-Stanza Lyrics Editor */}
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-200/80 dark:divide-zinc-800 overflow-hidden">
            {editorLayout === 'side' && (
              <div
                dir="ltr"
                className="hidden md:grid grid-cols-12 gap-4 px-4 py-2 bg-zinc-50/80 dark:bg-zinc-950/70 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400"
              >
                <div
                  dir={sourceDir}
                  className={
                    putTranslationOnLeft
                      ? 'col-span-5 order-2 pl-4 border-l border-zinc-200/80 dark:border-zinc-800/80 text-start'
                      : 'col-span-5 order-1 pr-4 border-r border-zinc-200/80 dark:border-zinc-800/80 text-start'
                  }
                >
                  {s.editor.originalCol}
                </div>
                <div
                  dir={targetDir}
                  className={
                    putTranslationOnLeft
                      ? 'col-span-7 order-1 text-start'
                      : 'col-span-7 order-2 text-start'
                  }
                >
                  {s.editor.translationCol}
                </div>
              </div>
            )}

            {activeJob.lines.map((line) => {
              if (line.kind === 'blank') {
                return (
                  <div
                    key={line.index}
                    className="h-3 bg-zinc-50/70 dark:bg-zinc-950/60"
                    aria-hidden="true"
                  />
                );
              }

              if (line.kind === 'section') {
                return (
                  <div
                    key={line.index}
                    className="px-4 py-2 bg-zinc-50 dark:bg-zinc-950 text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-400"
                  >
                    <bdi dir="ltr">{line.originalText}</bdi>
                  </div>
                );
              }

              const isRegenOpen = regenState?.lineIndex === line.index;
              const timeLabel =
                line.lrcTag ||
                (typeof line.startMs === 'number' ? msToLrcTimestamp(line.startMs) : undefined);

              return (
                <div key={line.index} className="px-3.5 sm:px-4 py-3 space-y-2">
                  <div
                    dir={editorLayout === 'side' ? 'ltr' : undefined}
                    className={
                      editorLayout === 'side'
                        ? 'grid grid-cols-1 md:grid-cols-12 gap-2.5 md:gap-4 items-start'
                        : 'space-y-2'
                    }
                  >
                    {/* Line Meta + Original Lyric */}
                    <div
                      dir={sourceDir}
                      className={
                        editorLayout === 'side'
                          ? putTranslationOnLeft
                            ? 'md:col-span-5 md:order-2 md:pl-4 md:border-l border-zinc-200/80 dark:border-zinc-800/80 flex items-start gap-2.5 min-w-0'
                            : 'md:col-span-5 md:order-1 md:pr-4 md:border-r border-zinc-200/80 dark:border-zinc-800/80 flex items-start gap-2.5 min-w-0'
                          : 'flex items-start gap-2.5 min-w-0'
                      }
                    >
                      <div className="shrink-0 flex flex-col items-center gap-1 pt-0.5">
                        <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 min-w-[22px] text-center">
                          {line.index}
                        </span>
                        {timeLabel && (
                          <span className="text-[10px] font-mono tabular-nums px-1 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                            <bdi dir="ltr">{timeLabel}</bdi>
                          </span>
                        )}
                      </div>
                      <p
                        dir={sourceDir}
                        className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed min-w-0 flex-1 text-start"
                      >
                        {line.originalText}
                      </p>
                    </div>

                    {/* Editable Translation + Inline Controls */}
                    <div
                      dir={targetDir}
                      className={
                        editorLayout === 'side'
                          ? putTranslationOnLeft
                            ? 'md:col-span-7 md:order-1 flex flex-col gap-1.5 min-w-0'
                            : 'md:col-span-7 md:order-2 flex flex-col gap-1.5 min-w-0'
                          : 'flex flex-col gap-1.5 min-w-0 ps-8'
                      }
                    >
                      <div className="flex items-start gap-2">
                        <textarea
                          dir={targetDir}
                          value={line.translatedText ?? ''}
                          onChange={(e) => handleLineEdit(line.index, e.target.value)}
                          rows={1}
                          onInput={(e) => {
                            const el = e.currentTarget;
                            el.style.height = 'auto';
                            el.style.height = `${el.scrollHeight}px`;
                          }}
                          className="flex-1 min-w-0 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 px-3 py-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-50 leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 resize-none overflow-hidden"
                        />
                        <button
                          type="button"
                          onClick={() => handleOpenRegen(line.index)}
                          title={s.editor.regenerate}
                          aria-label={s.editor.regenerate}
                          className={`p-1.5 rounded-md border transition-colors shrink-0 ${
                            isRegenOpen
                              ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-400 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-500 hover:text-sky-600 dark:hover:text-sky-400'
                          }`}
                        >
                          <Wand2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {line.isEditedByUser && (
                          <>
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 font-medium">
                              {s.editor.editedBadge}
                            </span>
                            {line.aiTranslatedText !== undefined && (
                              <button
                                type="button"
                                onClick={() => handleRestoreLine(line.index)}
                                className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{s.editor.restoreAi}</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      {/* Optional Meaning Note */}
                      {showNotes && line.explanation?.trim() && (
                        <div
                          dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
                          className="rounded-md bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/70 dark:border-sky-900/60 px-2.5 py-1.5 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-1.5 text-start"
                        >
                          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                          <span>
                            <strong className="font-semibold">{s.editor.noteLabel}:</strong>{' '}
                            <bdi dir="auto">{line.explanation}</bdi>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Inline Single-Line Rephrase Drawer */}
                  {isRegenOpen && regenState && (
                    <div className="ms-0 md:ms-8 rounded-md border border-sky-200 dark:border-sky-800/70 bg-sky-50/40 dark:bg-sky-950/20 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          value={regenState.direction}
                          onChange={(e) =>
                            setRegenState((prev) =>
                              prev ? { ...prev, direction: e.target.value } : prev
                            )
                          }
                          placeholder={s.editor.directionPlaceholder}
                          className="flex-1 min-w-[180px] rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        />
                        <button
                          type="button"
                          disabled={regenState.isLoading}
                          onClick={() => void handleExecuteRegen(line)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
                        >
                          {regenState.isLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          )}
                          <span>
                            {regenState.isLoading
                              ? s.editor.regenerating
                              : s.editor.regenerate}
                          </span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          s.editor.quickPoetic,
                          s.editor.quickSimpler,
                          s.editor.quickLiteral,
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={regenState.isLoading}
                            onClick={() => void handleExecuteRegen(line, preset)}
                            className="px-2 py-1 rounded text-[11px] font-medium bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-sky-400 transition-colors"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      {regenState.error && (
                        <p className="text-xs text-rose-600 dark:text-rose-400">
                          {regenState.error}
                        </p>
                      )}

                      {(regenState.primary || regenState.alternatives.length > 0) && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                            {s.editor.alternatives}
                          </div>
                          {[
                            ...(regenState.primary ? [regenState.primary] : []),
                            ...regenState.alternatives,
                          ].map((candidate, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                handleApplyCandidate(
                                  line.index,
                                  candidate,
                                  regenState.explanation
                                )
                              }
                              className="w-full text-start px-3 py-2 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 hover:border-sky-500 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 flex items-center justify-between gap-2 transition-colors"
                            >
                              <span dir={targetDir} className="flex-1">
                                {candidate}
                              </span>
                              <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                                {s.editor.apply}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
