'use client';

import React from 'react';
import {
  History,
  FileEdit,
  Play,
  Download,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { JobSummary } from '@/types/subtitle';
import { getLanguageName } from '@/lib/languages';
import {
  downloadClientJobSrt,
  getClientJob,
} from '@/lib/storage/client-job-store';

interface RecentHistoryProps {
  jobs: JobSummary[];
  isProcessing?: boolean;
  onOpenJob: (jobId: string) => void;
  onResumeJob: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
}

export function RecentHistory({
  jobs,
  isProcessing = false,
  onOpenJob,
  onResumeJob,
  onDeleteJob,
}: RecentHistoryProps) {
  const { uiLang, t } = useApp();

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
        <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
          <History className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
          <span>
            {t.history.title}{' '}
            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              ({jobs.length})
            </span>
          </span>
        </h2>
      </div>

      {jobs.length === 0 ? (
        <div className="p-8 text-center text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
          {t.history.empty}
        </div>
      ) : (
        <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
          {jobs.map((job) => {
            const isCompleted = job.stage === 'completed';
            const isFailed = job.stage === 'failed';

            return (
              <div
                key={job.id}
                className="px-4 sm:px-5 py-3.5 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700">
                        {getLanguageName(
                          job.detectedSourceLanguage || job.sourceLanguage,
                          uiLang
                        )}{' '}
                        {uiLang === 'ar' ? '←' : '→'}{' '}
                        {getLanguageName(job.targetLanguage, uiLang)}
                      </span>

                      {isCompleted ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                          <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                          <bdi dir="ltr">100%</bdi>
                        </span>
                      ) : isFailed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/25">
                          <AlertTriangle className="w-3 h-3" strokeWidth={1.75} />
                          <bdi dir="ltr">
                            {job.progressPercent}% ({job.translatedCount}/{job.totalEntries})
                          </bdi>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                          <Clock className="w-3 h-3" strokeWidth={1.75} />
                          <bdi dir="ltr">{job.progressPercent}%</bdi>
                        </span>
                      )}

                      {job.qualityScore !== undefined && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-zinc-500 dark:text-zinc-400">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" strokeWidth={1.75} />
                          <span>{uiLang === 'ar' ? 'الجودة:' : 'QA:'}</span>
                          <bdi dir="ltr">{job.qualityScore}%</bdi>
                        </span>
                      )}
                    </div>

                    <bdi
                      dir="ltr"
                      className="font-mono font-semibold text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 truncate max-w-full sm:max-w-md text-left"
                    >
                      {job.fileName}
                    </bdi>
                  </div>

                  <p className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5">
                    <span className="tabular-nums">
                      {uiLang === 'ar'
                        ? `تمت ترجمة ${job.translatedCount} من أصل ${job.totalEntries} سطر`
                        : `${job.translatedCount} / ${job.totalEntries} entries`}
                    </span>
                    <span>•</span>
                    <bdi dir="ltr" className="font-mono tabular-nums text-[11px]">
                      {new Date(job.updatedAt).toLocaleString()}
                    </bdi>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {!isCompleted && (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => onResumeJob(job.id)}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 disabled:pointer-events-none text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 flex items-center gap-1.5 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{t.history.resumeButton}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenJob(job.id)}
                    className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-sky-500/70 flex items-center gap-1.5 transition-colors"
                  >
                    <FileEdit className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{t.history.openButton}</span>
                  </button>

                  {job.translatedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const fullJob = getClientJob(job.id);
                        if (fullJob) {
                          downloadClientJobSrt(fullJob, {
                            useBom: job.targetLanguage === 'ar',
                          });
                        } else {
                          window.open(
                            `/api/jobs/${job.id}/export?bom=${
                              job.targetLanguage === 'ar' ? 'true' : 'false'
                            }`,
                            '_blank'
                          );
                        }
                      }}
                      className="p-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                      title={t.actions.exportSrt}
                    >
                      <Download className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteJob(job.id)}
                    className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    title={t.history.deleteButton}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
