'use client';

import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  ArrowUpRight,
  Clock,
  Hash,
  Code2,
  FileCheck2,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ValidationReport } from '@/types/subtitle';

interface ValidationReportViewProps {
  report?: ValidationReport;
  onJumpToSequence: (seq: number) => void;
}

export function ValidationReportView({
  report,
  onJumpToSequence,
}: ValidationReportViewProps) {
  const { t } = useApp();

  if (!report) {
    return (
      <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-8 text-center text-sm text-zinc-500">
        {t.workspace.validation.emptyNotice}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary Header Card */}
      <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 border ${
                report.isFullyValidated
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
              }`}
            >
              {report.isFullyValidated ? (
                <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
              ) : (
                <AlertTriangle className="w-5 h-5" strokeWidth={1.75} />
              )}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                {t.workspace.validation.title}
              </h3>
              <p
                className={`text-xs sm:text-sm font-medium mt-0.5 ${
                  report.isFullyValidated
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {report.isFullyValidated
                  ? t.workspace.validation.fullyValidated
                  : t.workspace.validation.needsReview}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-end">
              <span className="text-xs text-zinc-500 dark:text-zinc-400 block">
                {t.workspace.validation.qualityScore}
              </span>
              <span
                className={`font-mono tabular-nums text-2xl sm:text-3xl font-extrabold ${
                  report.qualityScore >= 95
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : report.qualityScore >= 80
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {report.qualityScore}%
              </span>
            </div>
          </div>
        </div>

        {/* Structural Integrity Comparison Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-4">
          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-500" strokeWidth={1.75} />
              <span>{t.workspace.validation.entryCountMatch}</span>
            </div>
            <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
              <bdi dir="ltr">
                {report.translatedEntryCount} / {report.originalEntryCount}
              </bdi>
            </p>
          </div>

          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Hash className="w-3.5 h-3.5 text-emerald-500" strokeWidth={1.75} />
              <span>{t.workspace.validation.sequenceMatch}</span>
            </div>
            <p
              className={`text-xs sm:text-sm font-bold mt-1 ${
                report.sequenceIntegrityMatch
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {report.sequenceIntegrityMatch
                ? t.workspace.validation.exactMatch
                : t.workspace.validation.sequenceMismatch}
            </p>
          </div>

          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Clock className="w-3.5 h-3.5 text-emerald-500" strokeWidth={1.75} />
              <span>{t.workspace.validation.timestampMatch}</span>
            </div>
            <p
              className={`text-xs sm:text-sm font-bold mt-1 ${
                report.timestampIntegrityMatch
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {report.timestampIntegrityMatch
                ? t.workspace.validation.exactMatch
                : t.workspace.validation.timestampModified}
            </p>
          </div>

          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Code2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
              <span>{t.workspace.validation.tagsPreserved}</span>
            </div>
            <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
              <bdi dir="ltr">
                {report.formattingTagsPreservedCount} / {report.formattingTagsTotalCount}
              </bdi>
            </p>
          </div>

          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Wrench className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
              <span>{t.workspace.validation.autoRepaired}</span>
            </div>
            <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-sky-600 dark:text-sky-400 mt-1">
              {report.autoRepairedCount}
            </p>
          </div>

          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" strokeWidth={1.75} />
              <span>{t.workspace.validation.unresolvedIssues}</span>
            </div>
            <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 mt-1">
              {report.unresolvedErrorsCount + report.unresolvedWarningsCount}
            </p>
          </div>
        </div>
      </div>

      {/* Detailed Issues & Auto-Repair Log */}
      <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-5 space-y-3">
        <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
          {t.workspace.validation.detailedLogTitle}{' '}
          <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            ({report.issues.length})
          </span>
        </h4>

        {report.issues.length === 0 ? (
          <div className="p-5 rounded-md bg-emerald-500/5 border border-emerald-500/20 flex items-center gap-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-5 h-5 shrink-0" strokeWidth={1.75} />
            <span className="tabular-nums">
              {t.workspace.validation.allCleanNotice} ({report.originalEntryCount})
            </span>
          </div>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
            {report.issues.map((issue) => (
              <div
                key={issue.id}
                className={`p-3 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  issue.autoRepaired
                    ? 'bg-zinc-50 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800'
                    : issue.severity === 'error'
                      ? 'bg-rose-50/50 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/60'
                      : 'bg-amber-50/50 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                        issue.autoRepaired
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : issue.severity === 'error'
                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {issue.autoRepaired
                        ? t.workspace.validation.autoRepairedBadge
                        : issue.severity === 'error'
                          ? t.workspace.validation.errorBadge
                          : issue.severity === 'warning'
                            ? t.workspace.validation.warningBadge
                            : t.workspace.validation.infoBadge}
                    </span>
                    <span
                      dir="auto"
                      className="font-semibold text-zinc-900 dark:text-zinc-100"
                    >
                      {issue.message}
                    </span>
                  </div>
                  {issue.repairDescription && (
                    <p
                      dir="auto"
                      className="text-emerald-700 dark:text-emerald-400"
                    >
                      ✓ {issue.repairDescription}
                    </p>
                  )}
                </div>

                {issue.sequence !== undefined && (
                  <button
                    type="button"
                    onClick={() => onJumpToSequence(issue.sequence!)}
                    className="px-3 py-1.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-sky-500/70 font-mono tabular-nums font-semibold flex items-center gap-1 shrink-0 self-start sm:self-center transition-colors"
                  >
                    <span>
                      {t.workspace.validation.jumpToEntry.replace(/\s*#$/, '')}{' '}
                      <bdi dir="ltr">#{issue.sequence}</bdi>
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
