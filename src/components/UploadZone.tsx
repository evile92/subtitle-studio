'use client';

import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertTriangle,
  X,
  Clock,
  Hash,
  Languages,
  Film,
  Users,
  Code2,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { parseSrtContent, ParseResult } from '@/lib/srt/parser';
import { decodeSubtitleBytes } from '@/lib/srt/sync';
import { getLanguageName } from '@/lib/languages';
import { SAMPLE_SUBTITLE_FILES, SampleSubtitleFile } from '@/lib/sample-subtitles';

export interface UploadedFileState {
  fileName: string;
  fileSize: number;
  content: string;
  parseResult: ParseResult;
}

interface UploadZoneProps {
  uploadedFile: UploadedFileState | null;
  onFileAccepted: (fileState: UploadedFileState) => void;
  onClearFile: () => void;
  onOpenDemoSample?: (sampleId: string) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function UploadZone({
  uploadedFile,
  onFileAccepted,
  onClearFile,
  onOpenDemoSample,
}: UploadZoneProps) {
  const { uiLang, t } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const processRawFileContent = async (
    fileName: string,
    fileSize: number,
    content: string
  ) => {
    setErrorMessage(null);
    setIsValidating(true);

    try {
      // 1. Instant client-side structural verification
      const localParsed = parseSrtContent(content, fileName);
      if (!localParsed.isValid) {
        setErrorMessage(
          localParsed.errors[0] ||
            (uiLang === 'ar'
              ? 'ملف SRT غير صالح أو تالف. يرجى التأكد من احتوائه على توقيتات ونصوص صحيحة.'
              : 'Invalid or corrupted SRT file. Please verify the file contains valid timestamps and dialogue.')
        );
        setIsValidating(false);
        return;
      }

      // 2. Server-side validation verification
      try {
        const res = await fetch('/api/validate-srt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName, content }),
        });
        const data = await res.json();
        if (!res.ok || !data.isValid) {
          setErrorMessage(
            data?.errors?.[0] ||
              data?.error ||
              (uiLang === 'ar'
                ? 'تعذر التحقق من صحة ملف SRT المرفوع.'
                : 'Server rejected the uploaded SRT file.')
          );
          setIsValidating(false);
          return;
        }
      } catch {
        // Fallback to localParsed if offline during validation check
      }

      onFileAccepted({
        fileName,
        fileSize,
        content,
        parseResult: localParsed,
      });
    } finally {
      setIsValidating(false);
    }
  };

  const handleFileObject = async (file: File) => {
    setErrorMessage(null);
    if (!file.name.toLowerCase().endsWith('.srt')) {
      setErrorMessage(
        uiLang === 'ar'
          ? `صيغة الملف "${file.name}" غير مدعومة حالياً. يرجى رفع ملف ترجمة بصيغة (.srt).`
          : `Unsupported file extension for "${file.name}". Please upload a valid SubRip (.srt) file.`
      );
      return;
    }

    if (file.size === 0) {
      setErrorMessage(
        uiLang === 'ar'
          ? 'الملف المرفوع فارغ ولا يحتوي على أي مقاطع ترجمة.'
          : 'The selected SRT file is empty (0 bytes).'
      );
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setErrorMessage(
        uiLang === 'ar'
          ? 'حجم الملف يتجاوز الحد الأقصى المسموح به (15 ميجابايت).'
          : 'File exceeds the maximum allowed upload size of 15 MB.'
      );
      return;
    }

    const buffer = await file.arrayBuffer();
    const text = decodeSubtitleBytes(buffer);
    await processRawFileContent(file.name, file.size, text);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleFileObject(file);
    }
  };

  const handleSampleSelect = async (sample: SampleSubtitleFile) => {
    const byteSize = new Blob([sample.content]).size;
    await processRawFileContent(sample.fileName, byteSize, sample.content);
  };

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200/90 dark:border-zinc-800/90 p-4 sm:p-5 transition-colors">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/25 tabular-nums">
              01
            </span>
            <span>{t.steps.step1Title}</span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {t.steps.step1Desc}
          </p>
        </div>

        {uploadedFile && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 transition-colors"
            >
              {t.upload.replaceButton}
            </button>
            <button
              type="button"
              onClick={onClearFile}
              className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              title={t.upload.clearButton}
              aria-label={t.upload.clearButton}
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".srt,application/x-subrip,text/plain"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileObject(f);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Validation Error Banner */}
      {errorMessage && (
        <div className="mb-4 p-3.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div className="flex-1 text-xs sm:text-sm">
            <p className="font-semibold text-rose-900 dark:text-rose-200">
              {t.upload.invalidTitle}
            </p>
            <p className="text-rose-700 dark:text-rose-300 mt-0.5">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-500 hover:text-rose-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!uploadedFile ? (
        <div>
          {/* Drag and Drop Area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-lg border border-dashed p-6 sm:p-8 text-center transition-colors ${
              isDragging
                ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/20'
                : 'border-zinc-300 dark:border-zinc-700 hover:border-sky-500/80 dark:hover:border-sky-500/70 bg-zinc-50/70 dark:bg-zinc-950/50'
            }`}
          >
            <div className="w-10 h-10 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <p className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-50">
              {isValidating ? t.upload.validating : t.upload.dropTitle}
            </p>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              {t.upload.dropSubtitle}
            </p>
            <div className="mt-4">
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors">
                <FileText className="w-4 h-4" strokeWidth={1.75} />
                {t.upload.selectButton}
              </span>
            </div>
          </div>

          {/* Built-in Sample Scripts for Instant Testing */}
          <div className="mt-4 pt-4 border-t border-zinc-200/80 dark:border-zinc-800/80">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2.5 flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
              <span>{t.upload.samplePrompt}</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SAMPLE_SUBTITLE_FILES.map((sample) => (
                <div
                  key={sample.id}
                  className="text-start p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/50 flex flex-col justify-between gap-3 transition-colors hover:border-sky-500/60 dark:hover:border-sky-500/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {uiLang === 'ar' ? sample.titleAr : sample.titleEn}
                      </span>
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0">
                        .SRT
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                      {uiLang === 'ar' ? sample.descriptionAr : sample.descriptionEn}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenDemoSample && (
                      <button
                        type="button"
                        onClick={() => onOpenDemoSample(sample.id)}
                        className="px-2.5 py-1.5 rounded-md text-[11px] font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
                      >
                        {uiLang === 'ar' ? 'عرض النتيجة الجاهزة' : 'View Live Demo'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSampleSelect(sample)}
                      className="px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:border-sky-500/70 transition-colors"
                    >
                      {uiLang === 'ar' ? 'تحميل الملف الخام' : 'Load .SRT File'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* Uploaded File Metadata Summary & Instant Cue Preview */
        <div className="space-y-3">
          <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200 dark:border-zinc-800 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-zinc-200/80 dark:border-zinc-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {t.upload.validBadge}
                    </span>
                  </div>
                  <p className="font-mono font-semibold text-xs sm:text-sm text-zinc-900 dark:text-zinc-50 truncate mt-0.5">
                    <bdi dir="ltr">{uploadedFile.fileName}</bdi>
                  </p>
                </div>
              </div>

              <bdi
                dir="ltr"
                className="text-xs font-mono tabular-nums px-2 py-1 rounded-md bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
              >
                {formatFileSize(uploadedFile.fileSize)}
              </bdi>
            </div>

            {/* Detailed Parsed Subtitle Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <Hash className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                  <span>{t.upload.fileStats.entriesCount}</span>
                </div>
                <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
                  {uploadedFile.parseResult.totalEntries.toLocaleString()}
                </p>
              </div>

              <div className="p-2.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                  <span>{t.upload.fileStats.duration}</span>
                </div>
                <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
                  <bdi dir="ltr">{formatDuration(uploadedFile.parseResult.totalDurationSeconds)}</bdi>
                </p>
              </div>

              <div className="p-2.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <Languages className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                  <span>{t.upload.fileStats.detectedLang}</span>
                </div>
                <p className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-zinc-50 mt-1 truncate">
                  {getLanguageName(uploadedFile.parseResult.detectedLanguage, uiLang)}
                </p>
              </div>

              <div className="p-2.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {uploadedFile.parseResult.speakerCount > 0 ? (
                    <>
                      <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                      <span>{t.upload.fileStats.speakersDetected}</span>
                    </>
                  ) : (
                    <>
                      <Code2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                      <span>{t.upload.fileStats.formattedLines}</span>
                    </>
                  )}
                </div>
                <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
                  {uploadedFile.parseResult.speakerCount > 0
                    ? uploadedFile.parseResult.speakerCount
                    : uploadedFile.parseResult.formattedEntryCount}
                </p>
              </div>
            </div>
          </div>

          {/* Instant SRT Cue Preview (First 5 Cues) */}
          {uploadedFile.parseResult.entries.length > 0 && (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 overflow-hidden">
              <div className="px-3.5 py-2 bg-zinc-50 dark:bg-zinc-900/90 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {uiLang === 'ar' ? 'معاينة أول 5 أسطر من الملف' : 'SRT Cue Sheet Preview (First 5 Cues)'}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  <bdi dir="ltr">
                    1–{Math.min(5, uploadedFile.parseResult.entries.length)} / {uploadedFile.parseResult.totalEntries}
                  </bdi>
                </span>
              </div>
              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                {uploadedFile.parseResult.entries.slice(0, 5).map((entry) => (
                  <div
                    key={entry.sequence}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-1.5 sm:gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 shrink-0">
                      <bdi
                        dir="ltr"
                        className="font-mono tabular-nums text-[11px] font-semibold text-sky-600 dark:text-sky-400 w-8"
                      >
                        #{entry.sequence}
                      </bdi>
                      <bdi
                        dir="ltr"
                        className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap"
                      >
                        {entry.startTime} → {entry.endTime}
                      </bdi>
                    </div>
                    <bdi
                      dir="auto"
                      className="text-xs text-zinc-800 dark:text-zinc-200 truncate flex-1 min-w-0"
                    >
                      {entry.originalText.replace(/\r?\n/g, ' ')}
                    </bdi>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
