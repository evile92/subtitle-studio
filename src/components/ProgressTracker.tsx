'use client';

import React from 'react';
import {
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Play,
  Square,
  FileEdit,
  ShieldCheck,
  Terminal,
  Activity,
  Layers,
  Hash,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PipelineStage, TranslationJob } from '@/types/subtitle';
import { getLanguageName } from '@/lib/languages';

interface ProgressTrackerProps {
  job: TranslationJob;
  isProcessing: boolean;
  isCancelling?: boolean;
  onCancelJob?: () => void;
  onResumeJob: () => void;
  onOpenWorkspace: () => void;
  onOpenSettings: () => void;
}

const ORDERED_STAGES: PipelineStage[] = [
  'uploading',
  'parsing',
  'analyzing_storyline',
  'building_context',
  'translating_batches',
  'checking_consistency',
  'validating_formatting',
  'preparing_download',
];

export function ProgressTracker({
  job,
  isProcessing,
  isCancelling = false,
  onCancelJob,
  onResumeJob,
  onOpenWorkspace,
  onOpenSettings,
}: ProgressTrackerProps) {
  const { uiLang, t } = useApp();

  const currentStageIndex =
    job.stage === 'completed'
      ? ORDERED_STAGES.length
      : ORDERED_STAGES.indexOf(job.stage);

  const isKeyOrAuthError = Boolean(
    job.errorMessage &&
      /api[\s_-]?key|401|403|unauthorized|aistudio|missing.*key/i.test(job.errorMessage)
  );

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5">
      {/* Header & Overall Progress Percentage */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200/80 dark:border-zinc-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              {getLanguageName(job.detectedSourceLanguage || job.sourceLanguage, uiLang)}{' '}
              {uiLang === 'ar' ? '←' : '→'}{' '}
              {getLanguageName(job.targetLanguage, uiLang)}
            </span>
            <bdi
              dir="ltr"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700"
            >
              <span className="truncate max-w-xs sm:max-w-md">{job.fileName}</span>
            </bdi>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-50 mt-2">
            {t.progress.title}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t.progress.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-end">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
              {t.progress.overallProgress}
            </span>
            <span className="font-mono tabular-nums text-2xl sm:text-3xl font-extrabold text-sky-600 dark:text-sky-400">
              <bdi dir="ltr">{job.progressPercent}%</bdi>
            </span>
          </div>

          {isProcessing && onCancelJob && (
            <button
              type="button"
              disabled={isCancelling}
              onClick={onCancelJob}
              className="px-4 py-2 rounded-md text-xs sm:text-sm font-semibold bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white flex items-center gap-2 transition-colors"
            >
              {isCancelling ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Square className="w-4 h-4 fill-current" />
              )}
              <span>
                {isCancelling ? t.actions.cancelling : t.actions.cancelTranslation}
              </span>
            </button>
          )}

          {job.stage === 'completed' && (
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="px-4 py-2 rounded-md text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-2 transition-colors"
            >
              <FileEdit className="w-4 h-4" strokeWidth={1.75} />
              <span>{t.actions.openWorkspace}</span>
            </button>
          )}

          {(job.stage === 'failed' || job.stage === 'paused') && !isProcessing && (
            <button
              type="button"
              onClick={onResumeJob}
              className="px-4 py-2 rounded-md text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 flex items-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4" strokeWidth={1.75} />
              <span>{t.actions.resumeTranslation}</span>
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-500 rounded-full ${
            job.stage === 'failed' || job.stage === 'paused'
              ? 'bg-amber-500'
              : job.stage === 'completed'
                ? 'bg-emerald-500'
                : 'bg-sky-600 dark:bg-sky-500'
          }`}
          style={{ width: `${Math.max(4, Math.min(100, job.progressPercent))}%` }}
        />
      </div>

      {/* Key Telemetry Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-md bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            <span>{t.progress.currentStage}</span>
          </div>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-50 mt-1">
            {t.progress.stages[job.stage]}
          </p>
        </div>

        <div className="p-3.5 rounded-md bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Hash className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            <span>{t.progress.translatedEntries}</span>
          </div>
          <p className="font-mono tabular-nums text-lg font-bold text-zinc-900 dark:text-zinc-50 mt-1">
            <bdi dir="ltr">
              {job.translatedCount.toLocaleString()}{' '}
              <span className="text-sm font-normal text-zinc-400">
                / {job.totalEntries.toLocaleString()}
              </span>
            </bdi>
          </p>
        </div>

        <div className="p-3.5 rounded-md bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            <span>{t.progress.currentBatch}</span>
          </div>
          <p className="font-mono tabular-nums text-lg font-bold text-zinc-900 dark:text-zinc-50 mt-1">
            <bdi dir="ltr">
              {job.currentBatch}
              <span className="text-sm font-normal text-zinc-400">
                {' '}
                / {job.totalBatches}
              </span>
            </bdi>
          </p>
        </div>
      </div>

      {/* Error or Missing AI Configuration Alert */}
      {job.errorMessage && (
        <div className="p-4 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="text-xs sm:text-sm space-y-1">
              <p className="font-bold text-rose-900 dark:text-rose-200">
                {t.progress.stages.failed}
              </p>
              <p dir="auto" className="text-rose-700 dark:text-rose-300">
                {job.errorMessage}
              </p>
              {isKeyOrAuthError && (
                <p className="text-xs text-rose-700/90 dark:text-rose-300/90">
                  {uiLang === 'ar' ? (
                    <>
                      تحتاج إلى مفتاح مجاني؟ احصل على مفتاح Gemini خلال دقيقة من{' '}
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-semibold hover:text-rose-900 dark:hover:text-white"
                      >
                        <bdi dir="ltr">aistudio.google.com</bdi>
                      </a>{' '}
                      ثم الصقه في الإعدادات.
                    </>
                  ) : (
                    <>
                      Need a free key? Get a Gemini API key in ~1 min at{' '}
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-semibold hover:text-rose-900 dark:hover:text-white"
                      >
                        aistudio.google.com
                      </a>
                      , then paste it in Settings.
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isKeyOrAuthError && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3.5 py-2 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900/50"
              >
                {t.nav.aiMissing}
              </button>
            )}
            <button
              type="button"
              disabled={isProcessing}
              onClick={onResumeJob}
              className="px-3.5 py-2 rounded-md text-xs font-semibold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:pointer-events-none text-white"
            >
              {t.actions.resumeTranslation}
            </button>
          </div>
        </div>
      )}

      {/* 8-Stage Pipeline Checklist */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {ORDERED_STAGES.map((stageKey, index) => {
          const isCompleted =
            job.stage === 'completed' ||
            (currentStageIndex > index && currentStageIndex !== -1);
          const isActive = job.stage === stageKey && isProcessing;

          return (
            <div
              key={stageKey}
              className={`p-3 rounded-md border flex items-center gap-2.5 text-xs transition-colors ${
                isCompleted
                  ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200'
                  : isActive
                    ? 'border-sky-500 bg-sky-500/10 text-zinc-950 dark:text-zinc-50 font-semibold'
                    : 'border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/50 dark:bg-zinc-950/30 text-zinc-400 dark:text-zinc-500'
              }`}
            >
              {isCompleted ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
              ) : isActive ? (
                <Loader2 className="w-4 h-4 text-sky-600 dark:text-sky-400 animate-spin shrink-0" />
              ) : (
                <div className="w-4 h-4 rounded-full border border-zinc-300 dark:border-zinc-700 shrink-0" />
              )}
              <span className="line-clamp-1">{t.progress.stages[stageKey]}</span>
            </div>
          );
        })}
      </div>

      {/* Live Pipeline Telemetry & Logs */}
      <div className="rounded-lg bg-zinc-950 text-zinc-200 p-4 border border-zinc-800">
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-zinc-800 text-xs text-zinc-400">
          <span className="flex items-center gap-2 font-semibold text-zinc-300">
            <Terminal className="w-3.5 h-3.5 text-sky-400" strokeWidth={1.75} />
            {t.progress.liveActivityLog}
          </span>
          {job.aiProviderUsed && (
            <bdi dir="ltr" className="font-mono text-[11px] text-sky-300">
              {job.aiProviderUsed.toUpperCase()} • {job.aiModelUsed}
            </bdi>
          )}
        </div>
        <div
          dir="ltr"
          className="max-h-48 overflow-y-auto space-y-1.5 font-mono text-xs text-left"
        >
          {job.logs.map((log, i) => (
            <div key={i} className="flex items-start gap-2 leading-relaxed">
              <span className="text-zinc-500 tabular-nums shrink-0">
                [{new Date(log.timestamp).toLocaleTimeString()}]
              </span>
              <span
                className={
                  log.level === 'error'
                    ? 'text-rose-400'
                    : log.level === 'warning'
                      ? 'text-amber-300'
                      : log.level === 'success'
                        ? 'text-emerald-400'
                        : 'text-zinc-300'
                }
              >
                {log.message}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Persistent Job Assurance Note */}
      <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 pt-1">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
        <span>{t.progress.leaveSafeNote}</span>
      </div>
    </div>
  );
}
