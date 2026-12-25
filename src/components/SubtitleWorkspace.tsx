'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Download,
  RotateCcw,
  Copy,
  Check,
  Save,
  AlertTriangle,
  FileEdit,
  MonitorPlay,
  BookOpen,
  ShieldCheck,
  Loader2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Wand2,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  GlossaryItem,
  SubtitleEntry,
  TranslationJob,
} from '@/types/subtitle';
import {
  getArabicDialectOption,
  getLanguageName,
  isRtlLanguage,
} from '@/lib/languages';
import {
  isOmittedSubtitleToken,
  isStandaloneFillerCandidate,
} from '@/lib/translation/arabic-engine';
import {
  detectEntriesNeedingProofread,
  extractResidualLatinWords,
  type ProofreadChangeItem,
  type ProofreadResultSummary,
} from '@/lib/translation/proofread-utils';
import { SubtitlePreview } from './SubtitlePreview';
import { ContextProfileView } from './ContextProfileView';
import { ValidationReportView } from './ValidationReportView';
import { getActiveUserClientAIConfig } from '@/lib/storage/client-config';
import {
  downloadClientJobSrt,
  saveClientJob,
} from '@/lib/storage/client-job-store';
import { validateAndRepairTranslations } from '@/lib/translation/validator';

interface SubtitleWorkspaceProps {
  job: TranslationJob;
  onJobUpdated: (updatedJob: TranslationJob) => void;
  onStartNewTranslation: () => void;
  onOpenSettings?: () => void;
  onResumeJob?: () => void;
}

type WorkspaceTab = 'editor' | 'preview' | 'context' | 'validation';
type FilterMode = 'all' | 'warnings' | 'edited' | 'untranslated';

const PAGE_SIZE = 50;

export function SubtitleWorkspace({
  job,
  onJobUpdated,
  onStartNewTranslation,
  onOpenSettings,
  onResumeJob,
}: SubtitleWorkspaceProps) {
  const { uiLang, t } = useApp();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('editor');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedSequence, setSelectedSequence] = useState<number>(
    job.entries[0]?.sequence || 1
  );
  const editorListTopRef = useRef<HTMLDivElement | null>(null);

  // Local draft edits map: sequence -> edited text
  const [draftEdits, setDraftEdits] = useState<Record<number, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [copiedSequence, setCopiedSequence] = useState<number | null>(null);

  // Contextual single-entry regeneration state
  const [regeneratingSeq, setRegeneratingSeq] = useState<number | null>(null);
  const [regenPromptSeq, setRegenPromptSeq] = useState<number | null>(null);
  const [customLineInstruction, setCustomLineInstruction] = useState('');
  const [regenAlternatives, setRegenAlternatives] = useState<
    Record<number, string[]>
  >({});
  const [regenError, setRegenError] = useState<string | null>(null);
  const [regenErrorBySeq, setRegenErrorBySeq] = useState<Record<number, string>>({});

  // Export dropdown state
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const persistClientJobIfNotDemo = (updatedJob: TranslationJob) => {
    if (!updatedJob.isDemo) {
      saveClientJob(updatedJob);
    }
  };

  const hasExportableTranslations = useMemo(
    () =>
      job.translatedCount > 0 ||
      job.entries.some(
        (e) =>
          Boolean(e.isOmitted) ||
          Boolean(e.translatedText && e.translatedText.trim().length > 0)
      ),
    [job.translatedCount, job.entries]
  );

  // Second-pass AI Proofread & Linguistic Fix state
  const [isProofreading, setIsProofreading] = useState(false);
  const [proofreadProgress, setProofreadProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [proofreadMenuOpen, setProofreadMenuOpen] = useState(false);
  const [proofreadSummary, setProofreadSummary] =
    useState<ProofreadResultSummary | null>(null);
  const [showProofreadDetails, setShowProofreadDetails] = useState(true);

  const isTargetRtl = isRtlLanguage(job.targetLanguage);
  const isSourceRtl = isRtlLanguage(
    job.detectedSourceLanguage || job.sourceLanguage
  );
  const putTranslationOnLeft = isSourceRtl && !isTargetRtl;

  const warningEntriesCount = useMemo(
    () =>
      job.entries.filter(
        (e) => (e.warnings && e.warnings.length > 0) || e.status === 'warning'
      ).length,
    [job.entries]
  );

  const editedEntriesCount = useMemo(
    () =>
      job.entries.filter(
        (e) => e.isEditedByUser || draftEdits[e.sequence] !== undefined
      ).length,
    [job.entries, draftEdits]
  );

  const untranslatedEntriesCount = useMemo(
    () =>
      job.entries.filter(
        (e) =>
          !e.isOmitted &&
          !(draftEdits[e.sequence] ?? e.translatedText ?? '').trim()
      ).length,
    [job.entries, draftEdits]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return job.entries.filter((entry) => {
      const currentTrans =
        draftEdits[entry.sequence] ?? entry.translatedText ?? '';

      if (filterMode === 'warnings') {
        const hasWarn =
          (entry.warnings && entry.warnings.length > 0) ||
          entry.status === 'warning';
        if (!hasWarn) return false;
      } else if (filterMode === 'edited') {
        if (!entry.isEditedByUser && draftEdits[entry.sequence] === undefined) {
          return false;
        }
      } else if (filterMode === 'untranslated') {
        if (entry.isOmitted || currentTrans.trim().length > 0) return false;
      }

      if (!q) return true;
      const seqMatch =
        `#${entry.sequence}` === q || String(entry.sequence).includes(q);
      const origMatch = entry.originalText.toLowerCase().includes(q);
      const transMatch = currentTrans.toLowerCase().includes(q);
      const speakerMatch = entry.speakerLabel?.toLowerCase().includes(q);

      return Boolean(seqMatch || origMatch || transMatch || speakerMatch);
    });
  }, [job.entries, draftEdits, filterMode, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safeCurrentPage - 1) * PAGE_SIZE;

  const paginatedEntries = useMemo(
    () => filteredEntries.slice(pageStartIndex, pageStartIndex + PAGE_SIZE),
    [filteredEntries, pageStartIndex]
  );

  const visiblePageNumbers = useMemo(() => {
    const pages: Array<number | 'ellipsis'> = [];
    if (totalPages <= 7) {
      for (let p = 1; p <= totalPages; p++) pages.push(p);
      return pages;
    }

    pages.push(1);
    const start = Math.max(2, safeCurrentPage - 1);
    const end = Math.min(totalPages - 1, safeCurrentPage + 1);
    if (start > 2) pages.push('ellipsis');
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [safeCurrentPage, totalPages]);

  const handleFilterChange = (nextFilter: FilterMode) => {
    setFilterMode(nextFilter);
    setCurrentPage(1);
  };

  const handleSearchChange = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    setCurrentPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    editorListTopRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const handleTextChange = (sequence: number, newValue: string) => {
    setDraftEdits((prev) => ({
      ...prev,
      [sequence]: newValue,
    }));
    setSaveSuccess(false);
  };

  const persistEntryUpdates = async (
    updates: Array<{
      sequence: number;
      translatedText: string;
      isEditedByUser?: boolean;
      restoreAi?: boolean;
    }>
  ) => {
    setIsSaving(true);
    try {
      const updatesBySeq = new Map<
        number,
        { translatedText: string; isEditedByUser?: boolean; restoreAi?: boolean }
      >();
      for (const item of updates) {
        if (typeof item.sequence === 'number') {
          updatesBySeq.set(item.sequence, item);
        }
      }

      const updatedEntries = job.entries.map((entry) => {
        const upd = updatesBySeq.get(entry.sequence);
        if (!upd) return { ...entry };
        if (upd.restoreAi && entry.aiTranslatedText) {
          if (
            isOmittedSubtitleToken(entry.aiTranslatedText) &&
            isStandaloneFillerCandidate(entry.originalText)
          ) {
            return {
              ...entry,
              translatedText: '',
              isOmitted: true,
              isEditedByUser: false,
              status: 'translated' as const,
            };
          }
          return {
            ...entry,
            translatedText: entry.aiTranslatedText,
            isOmitted: false,
            isEditedByUser: false,
            status: 'translated' as const,
          };
        }
        const nextVal = String(upd.translatedText ?? '');
        return {
          ...entry,
          translatedText: nextVal,
          isOmitted: nextVal.trim().length === 0 && Boolean(entry.isOmitted),
          isEditedByUser: upd.isEditedByUser ?? true,
          status: 'edited' as const,
        };
      });

      const effectiveSource =
        job.sourceLanguage === 'auto'
          ? job.detectedSourceLanguage || 'en'
          : job.sourceLanguage;

      const qaResult = validateAndRepairTranslations({
        originalEntries: job.entries,
        translatedEntries: updatedEntries,
        glossary: job.glossary,
        sourceLanguage: effectiveSource,
        targetLanguage: job.targetLanguage,
      });

      const updatedJob: TranslationJob = {
        ...job,
        entries: qaResult.repairedEntries,
        validationReport: qaResult.report,
        translatedCount: qaResult.report.translatedEntryCount,
      };

      persistClientJobIfNotDemo(updatedJob);
      onJobUpdated(updatedJob);

      setDraftEdits((prev) => {
        const next = { ...prev };
        for (const u of updates) {
          delete next[u.sequence];
        }
        return next;
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAllDrafts = async () => {
    const entriesToSave = Object.entries(draftEdits).map(
      ([seqStr, translatedText]) => ({
        sequence: Number(seqStr),
        translatedText,
        isEditedByUser: true,
      })
    );
    if (entriesToSave.length === 0) return;
    await persistEntryUpdates(entriesToSave);
  };

  const handleSingleEntryBlurSave = async (entry: SubtitleEntry) => {
    const draft = draftEdits[entry.sequence];
    if (draft === undefined || draft === entry.translatedText) return;
    await persistEntryUpdates([
      {
        sequence: entry.sequence,
        translatedText: draft,
        isEditedByUser: true,
      },
    ]);
  };

  const handleRestoreAiTranslation = async (entry: SubtitleEntry) => {
    await persistEntryUpdates([
      {
        sequence: entry.sequence,
        translatedText: entry.aiTranslatedText || entry.translatedText || '',
        isEditedByUser: false,
        restoreAi: true,
      },
    ]);
  };

  const handleCopyTranslation = async (sequence: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSequence(sequence);
      setTimeout(() => setCopiedSequence(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRegenerateEntry = async (
    sequence: number,
    instruction?: string
  ) => {
    setRegeneratingSeq(sequence);
    setRegenError(null);
    setRegenErrorBySeq((prev) => {
      if (prev[sequence] === undefined) return prev;
      const next = { ...prev };
      delete next[sequence];
      return next;
    });
    try {
      const userAIConfig = getActiveUserClientAIConfig();
      const targetIdx = job.entries.findIndex((e) => e.sequence === sequence);
      const compactEntries =
        targetIdx !== -1
          ? job.entries.slice(
              Math.max(0, targetIdx - 6),
              Math.min(job.entries.length, targetIdx + 7)
            )
          : job.entries;

      const res = await fetch(`/api/jobs/${job.id}/regenerate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sequence,
          customInstruction: instruction,
          userAIConfig,
          job: {
            ...job,
            entries: compactEntries,
            batches: [],
            logs: [],
          },
        }),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        entry?: SubtitleEntry;
        alternatives?: string[];
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 504
            ? uiLang === 'ar'
              ? 'انتهت مهلة الطلب على الخادم. يرجى المحاولة مجدداً.'
              : 'Server request timed out. Please try again.'
            : uiLang === 'ar'
              ? `أعاد الخادم استجابة غير متوقعة (${res.status}).`
              : `Server returned an unexpected response (${res.status}).`
        );
      }

      if (!res.ok) {
        const msg =
          data.error ||
          (uiLang === 'ar'
            ? 'تعذر إعادة توليد هذا السطر.'
            : 'Failed to regenerate subtitle line.');
        setRegenErrorBySeq((prev) => ({ ...prev, [sequence]: msg }));
        return;
      }

      if (data.entry) {
        const updatedEntries = job.entries.map((e) =>
          e.sequence === sequence ? data.entry! : { ...e }
        );
        const effectiveSource =
          job.sourceLanguage === 'auto'
            ? job.detectedSourceLanguage || 'en'
            : job.sourceLanguage;

        const qaResult = validateAndRepairTranslations({
          originalEntries: job.entries,
          translatedEntries: updatedEntries,
          glossary: job.glossary,
          sourceLanguage: effectiveSource,
          targetLanguage: job.targetLanguage,
        });

        const updatedJob: TranslationJob = {
          ...job,
          entries: qaResult.repairedEntries,
          validationReport: qaResult.report,
          translatedCount: qaResult.report.translatedEntryCount,
        };
        persistClientJobIfNotDemo(updatedJob);
        onJobUpdated(updatedJob);

        setDraftEdits((prev) => {
          if (prev[sequence] === undefined) return prev;
          const next = { ...prev };
          delete next[sequence];
          return next;
        });
      }

      if (Array.isArray(data.alternatives) && data.alternatives.length > 0) {
        setRegenAlternatives((prev) => ({
          ...prev,
          [sequence]: data.alternatives!,
        }));
      }
      setRegenPromptSeq(null);
      setCustomLineInstruction('');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : uiLang === 'ar'
            ? 'فشلت إعادة توليد السطر.'
            : 'Failed to regenerate subtitle.';
      setRegenErrorBySeq((prev) => ({ ...prev, [sequence]: msg }));
    } finally {
      setRegeneratingSeq(null);
    }
  };

  const handleUpdateGlossary = async (updatedGlossary: GlossaryItem[]) => {
    const cleanedGlossary = updatedGlossary.filter(
      (g) => g.sourceTerm && g.targetTerm
    );
    const effectiveSource =
      job.sourceLanguage === 'auto'
        ? job.detectedSourceLanguage || 'en'
        : job.sourceLanguage;

    const qaResult = validateAndRepairTranslations({
      originalEntries: job.entries,
      translatedEntries: job.entries,
      glossary: cleanedGlossary,
      sourceLanguage: effectiveSource,
      targetLanguage: job.targetLanguage,
    });

    const updatedJob: TranslationJob = {
      ...job,
      glossary: cleanedGlossary,
      entries: qaResult.repairedEntries,
      validationReport: qaResult.report,
    };

    persistClientJobIfNotDemo(updatedJob);
    onJobUpdated(updatedJob);
  };

  const handleRunProofread = async (scope: 'smart' | 'all' = 'smart') => {
    setProofreadMenuOpen(false);
    setIsProofreading(true);
    setProofreadProgress(null);
    setRegenError(null);

    try {
      const userAIConfig = getActiveUserClientAIConfig();
      const effectiveSource =
        job.sourceLanguage === 'auto'
          ? job.detectedSourceLanguage || 'en'
          : job.sourceLanguage;
      const isArabic = job.targetLanguage.toLowerCase() === 'ar';

      const draftSnapshot = { ...draftEdits };
      const pendingDraftSeqs = Object.keys(draftSnapshot).map(Number);

      const workingEntries = job.entries.map((e) => {
        const draft = draftSnapshot[e.sequence];
        if (draft !== undefined) {
          return {
            ...e,
            translatedText: draft,
            isEditedByUser: true,
          };
        }
        return { ...e };
      });
      const entriesBySeq = new Map<number, SubtitleEntry>();
      for (const e of workingEntries) {
        entriesBySeq.set(e.sequence, e);
      }

      const detection = detectEntriesNeedingProofread(
        workingEntries,
        job.targetLanguage
      );

      let targetSequenceList: number[] = [];
      let effectiveScope: 'smart' | 'all' = scope;

      if (scope === 'smart') {
        if (detection.sequences.length > 0) {
          targetSequenceList = detection.sequences;
        } else {
          effectiveScope = 'all';
          targetSequenceList = workingEntries
            .filter((e) => !e.isSoundEffect && !e.isOmitted)
            .map((e) => e.sequence);
        }
      } else {
        targetSequenceList = workingEntries
          .filter((e) => !e.isSoundEffect && !e.isOmitted)
          .map((e) => e.sequence);
      }

      const targetEntries = targetSequenceList
        .map((seq) => entriesBySeq.get(seq))
        .filter((e): e is SubtitleEntry => Boolean(e));

      const PROOFREAD_BATCH_SIZE = 25;
      const totalBatches = Math.max(
        1,
        Math.ceil(targetEntries.length / PROOFREAD_BATCH_SIZE)
      );
      const allChanges: ProofreadChangeItem[] = [];

      for (let bIdx = 0; bIdx < totalBatches; bIdx++) {
        setProofreadProgress({ current: bIdx + 1, total: totalBatches });

        const batchSlice = targetEntries.slice(
          bIdx * PROOFREAD_BATCH_SIZE,
          (bIdx + 1) * PROOFREAD_BATCH_SIZE
        );
        if (batchSlice.length === 0) continue;

        const contextEntries: SubtitleEntry[] = [];
        const includedContextSeqs = new Set(batchSlice.map((e) => e.sequence));
        for (const item of batchSlice) {
          for (const offset of [-4, -3, -2, -1, 1, 2, 3, 4]) {
            const neighbor = entriesBySeq.get(item.sequence + offset);
            if (neighbor && !includedContextSeqs.has(neighbor.sequence)) {
              contextEntries.push(neighbor);
              includedContextSeqs.add(neighbor.sequence);
            }
          }
        }

        const res = await fetch('/api/pipeline/proofread-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetEntries: batchSlice,
            contextEntries,
            reasonsBySequence: detection.reasonsBySequence,
            sourceLanguage: effectiveSource,
            targetLanguage: job.targetLanguage,
            arabicDialect: job.arabicDialect,
            preferences: job.preferences,
            contextProfile: job.contextProfile,
            glossary: job.glossary,
            userAIConfig,
          }),
        });

        const rawText = await res.text();
        let data: {
          error?: string;
          revisions?: Array<{
            sequence: number;
            revisedText: string;
            isOmitted?: boolean;
            reason: string;
            changed: boolean;
            previousClean: string;
            nextClean: string;
          }>;
        } = {};

        try {
          data = JSON.parse(rawText);
        } catch {
          throw new Error(
            res.status === 504
              ? uiLang === 'ar'
                ? `انتهت مهلة الدفعة ${bIdx + 1}/${totalBatches} على الخادم. تم حفظ الدفعات السابقة.`
                : `Batch ${bIdx + 1}/${totalBatches} timed out on the server. Previously completed proofread batches were saved.`
              : uiLang === 'ar'
                ? `أعاد الخادم استجابة غير متوقعة للدفعة ${bIdx + 1}/${totalBatches}.`
                : `Server returned an unexpected response on batch ${bIdx + 1}/${totalBatches}.`
          );
        }

        if (!res.ok) {
          throw new Error(
            data.error ||
              (uiLang === 'ar'
                ? `تعذر تدقيق الدفعة ${bIdx + 1}/${totalBatches}.`
                : `Failed to proofread batch ${bIdx + 1}/${totalBatches}.`)
          );
        }

        if (Array.isArray(data.revisions)) {
          for (const rev of data.revisions) {
            const targetEntry = entriesBySeq.get(rev.sequence);
            if (!targetEntry) continue;

            if (rev.changed) {
              if (!targetEntry.aiTranslatedText) {
                targetEntry.aiTranslatedText = targetEntry.translatedText;
              }
              targetEntry.translatedText = rev.revisedText;
              targetEntry.isOmitted = rev.isOmitted ? true : undefined;
              targetEntry.status = 'repaired';
              targetEntry.translationNotes = rev.reason;

              allChanges.push({
                sequence: targetEntry.sequence,
                originalText: targetEntry.originalText,
                previousTranslation: rev.previousClean,
                revisedTranslation: rev.nextClean,
                reason: rev.reason,
              });
            } else if (targetEntry.translatedText) {
              targetEntry.translatedText = rev.revisedText;
            }
          }
        }

        const qaResult = validateAndRepairTranslations({
          originalEntries: job.entries,
          translatedEntries: workingEntries,
          glossary: job.glossary,
          sourceLanguage: effectiveSource,
          targetLanguage: job.targetLanguage,
        });

        const updatedJob: TranslationJob = {
          ...job,
          entries: qaResult.repairedEntries,
          validationReport: qaResult.report,
          translatedCount: qaResult.report.translatedEntryCount,
        };

        persistClientJobIfNotDemo(updatedJob);
        onJobUpdated(updatedJob);

        if (pendingDraftSeqs.length > 0) {
          setDraftEdits((prev) => {
            const next = { ...prev };
            let changed = false;
            for (const seq of pendingDraftSeqs) {
              if (next[seq] !== undefined && next[seq] === draftSnapshot[seq]) {
                delete next[seq];
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      }

      const remainingEnglishCount = isArabic
        ? workingEntries.filter(
            (e) =>
              !e.isSoundEffect &&
              !e.isOmitted &&
              extractResidualLatinWords(e.translatedText || '').length > 0
          ).length
        : 0;

      setProofreadSummary({
        scopeUsed: effectiveScope,
        totalEntriesInJob: job.totalEntries,
        reviewedCount: targetEntries.length,
        correctedCount: allChanges.length,
        remainingEnglishCount,
        changes: allChanges,
      });
      setShowProofreadDetails(true);
    } catch (err) {
      setRegenError(
        err instanceof Error
          ? err.message
          : uiLang === 'ar'
            ? 'تعذر تشغيل التدقيق اللغوي الذكي.'
            : 'Failed to run AI proofreading.'
      );
    } finally {
      setIsProofreading(false);
      setProofreadProgress(null);
    }
  };

  const triggerDownload = (options: { bom?: boolean; bilingual?: boolean } = {}) => {
    downloadClientJobSrt(job, {
      useBom: options.bom,
      bilingual: options.bilingual,
    });
    setExportMenuOpen(false);
  };

  const handleJumpToSequence = (seq: number) => {
    setActiveTab('editor');
    setFilterMode('all');
    setSearchQuery('');
    setSelectedSequence(seq);

    const targetIndex = job.entries.findIndex((e) => e.sequence === seq);
    setCurrentPage(targetIndex !== -1 ? Math.floor(targetIndex / PAGE_SIZE) + 1 : 1);

    setTimeout(() => {
      const el = document.getElementById(`subtitle-row-${seq}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  return (
    <div className="space-y-5">
      {/* Top Workspace Action Bar */}
      <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700">
              {getLanguageName(job.detectedSourceLanguage || job.sourceLanguage, uiLang)}{' '}
              {uiLang === 'ar' ? '←' : '→'}{' '}
              {getLanguageName(job.targetLanguage, uiLang)}
              {job.targetLanguage === 'ar' && job.arabicDialect
                ? ` (${getArabicDialectOption(job.arabicDialect).nativeLabel})`
                : ''}
            </span>
            {job.validationReport && (
              <span
                className={`px-2 py-0.5 rounded font-mono tabular-nums text-xs font-semibold flex items-center gap-1 border ${
                  job.validationReport.isFullyValidated
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                    : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {uiLang === 'ar' ? 'الجودة:' : 'QA:'} {job.validationReport.qualityScore}%
                </span>
              </span>
            )}
            <bdi
              dir="ltr"
              className="font-mono font-bold text-sm text-zinc-900 dark:text-zinc-50 truncate max-w-md"
            >
              {job.fileName}
            </bdi>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {uiLang === 'ar'
              ? `تمت ترجمة ${job.translatedCount} من ${job.totalEntries} مقطعاً • ${job.glossary.length} مصطلحاً نشطاً في المسرد`
              : `${job.translatedCount} / ${job.totalEntries} entries translated • ${job.glossary.length} glossary terms active`}
          </p>
        </div>

        {/* Save Changes & Export SRT Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {Object.keys(draftEdits).length > 0 && (
            <button
              type="button"
              onClick={handleSaveAllDrafts}
              disabled={isSaving}
              className="px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" strokeWidth={1.75} />
              )}
              <span className="tabular-nums">
                {t.workspace.entryActions.saveChanges} ({Object.keys(draftEdits).length})
              </span>
            </button>
          )}

          {saveSuccess && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 px-2">
              <Check className="w-4 h-4" strokeWidth={1.75} />
              {t.workspace.entryActions.saved}
            </span>
          )}

          {/* Second-Pass AI Proofread & Linguistic Fix Dropdown Button */}
          <div className="relative">
            <div className="inline-flex rounded-md">
              <button
                type="button"
                disabled={isProofreading || !hasExportableTranslations}
                onClick={() => handleRunProofread('smart')}
                className="px-3 py-2 rounded-s-md text-xs sm:text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white flex items-center gap-1.5 transition-colors"
              >
                {isProofreading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" strokeWidth={1.75} />
                )}
                <span className="tabular-nums">
                  {isProofreading
                    ? `${t.workspace.proofread.running}${
                        proofreadProgress
                          ? ` (${proofreadProgress.current}/${proofreadProgress.total})`
                          : ''
                      }`
                    : t.workspace.proofread.button}
                </span>
              </button>
              <button
                type="button"
                disabled={isProofreading || !hasExportableTranslations}
                onClick={() => setProofreadMenuOpen(!proofreadMenuOpen)}
                className="px-2 py-2 rounded-e-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 disabled:cursor-not-allowed text-white border-s border-emerald-500 transition-colors"
                aria-label="Proofread options"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {proofreadMenuOpen && (
              <div className="absolute end-0 mt-1.5 w-72 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-lg p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => handleRunProofread('smart')}
                  className="w-full text-start px-3 py-2 rounded text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <Wand2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" strokeWidth={1.75} />
                  <span>{t.workspace.proofread.smartMode}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRunProofread('all')}
                  className="w-full text-start px-3 py-2 rounded text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <Wand2 className="w-3.5 h-3.5 text-sky-500 shrink-0" strokeWidth={1.75} />
                  <span>{t.workspace.proofread.fullMode}</span>
                </button>
              </div>
            )}
          </div>

          {/* Export Dropdown Button */}
          <div className="relative">
            <div className="inline-flex rounded-md">
              <button
                type="button"
                disabled={!hasExportableTranslations}
                title={
                  !hasExportableTranslations
                    ? uiLang === 'ar'
                      ? 'قم بترجمة دفعة واحدة على الأقل قبل التحميل'
                      : 'Translate at least one batch before downloading'
                    : t.actions.exportSrt
                }
                onClick={() => triggerDownload({ bom: job.targetLanguage === 'ar' })}
                className="px-3.5 py-2 rounded-s-md text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 disabled:opacity-45 disabled:cursor-not-allowed text-white flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" strokeWidth={1.75} />
                <span>{t.actions.exportSrt}</span>
              </button>
              <button
                type="button"
                disabled={!hasExportableTranslations}
                onClick={() => {
                  if (!hasExportableTranslations) return;
                  setExportMenuOpen(!exportMenuOpen);
                }}
                className="px-2 py-2 rounded-e-md bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 dark:text-zinc-950 disabled:opacity-45 disabled:cursor-not-allowed text-white border-s border-sky-500/60 dark:border-sky-700/40 transition-colors"
                aria-label="More export options"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {exportMenuOpen && hasExportableTranslations && (
              <div className="absolute end-0 mt-1.5 w-64 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-lg p-1.5 z-30 space-y-1">
                <button
                  type="button"
                  onClick={() => triggerDownload({ bom: false })}
                  className="w-full text-start px-3 py-2 rounded text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-sky-500" strokeWidth={1.75} />
                  <span>
                    {t.actions.exportSrt} <bdi dir="ltr">(UTF-8)</bdi>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload({ bom: true })}
                  className="w-full text-start px-3 py-2 rounded text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-500" strokeWidth={1.75} />
                  <span>{t.actions.exportBomSrt}</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerDownload({ bom: true, bilingual: true })}
                  className="w-full text-start px-3 py-2 rounded text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                  <span>{t.actions.exportBilingualSrt}</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onStartNewTranslation}
            className="px-3 py-2 rounded-md text-xs sm:text-sm font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 transition-colors"
          >
            {t.actions.newTranslation}
          </button>
        </div>
      </div>

      {job.isDemo && (
        <div className="p-4 rounded-lg bg-sky-500/5 border border-sky-500/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950">
                <MonitorPlay className="w-3 h-3" strokeWidth={1.75} />
                {uiLang === 'ar'
                  ? 'معاينة تجريبية جاهزة (بدون مفتاح)'
                  : 'Interactive Pre-Translated Demo'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300">
              {uiLang === 'ar'
                ? 'جرّب المحرر، المعاينة السينمائية، تحليل القصة، وتصدير ملف SRT بحرية. اربط مفتاحك الخاص في أي وقت لترجمة ملفاتك.'
                : 'Explore the editor, cinema preview, storyline map, and SRT export freely. Connect your own API key anytime to translate your own files.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
              >
                {t.nav.aiMissing}
              </button>
            )}
            <button
              type="button"
              onClick={onStartNewTranslation}
              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:border-sky-500/70 transition-colors"
            >
              {uiLang === 'ar' ? 'ترجمة ملفك الخاص' : 'Translate Your File'}
            </button>
          </div>
        </div>
      )}

      {!hasExportableTranslations && (
        <div className="p-4 rounded-lg bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300/80 dark:border-amber-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-200">
              {uiLang === 'ar' ? (
                <>
                  لم تُترجم أي أسطر بعد (<bdi dir="ltr">0 / {job.totalEntries}</bdi>). تم تعطيل التحميل مؤقتاً حتى تكتمل دفعة واحدة على الأقل لتجنب تحميل ملف غير مترجم.
                </>
              ) : (
                `No lines have been translated yet (0 / ${job.totalEntries}). Download is disabled until at least one batch finishes so you don't export an untranslated file.`
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                {t.nav.aiMissing}
              </button>
            )}
            {onResumeJob && job.stage !== 'completed' && (
              <button
                type="button"
                onClick={onResumeJob}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-zinc-950"
              >
                {t.actions.resumeTranslation}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Workspace Navigation Tabs */}
      <div className="border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <div className="inline-flex flex-wrap items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('editor')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'editor'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <FileEdit className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.workspace.tabs.editor}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'preview'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <MonitorPlay className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.workspace.tabs.preview}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('context')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'context'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <BookOpen className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.workspace.tabs.context}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('validation')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === 'validation'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-sky-400 shadow-2xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            <span>{t.workspace.tabs.validation}</span>
            {warningEntriesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded font-mono tabular-nums text-[11px] bg-amber-600 text-white dark:bg-amber-500 dark:text-zinc-950">
                {warningEntriesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {regenError && (
        <div className="p-3.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{regenError}</span>
          <button
            type="button"
            onClick={() => setRegenError(null)}
            className="font-bold underline"
          >
            {uiLang === 'ar' ? 'إغلاق' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* Second-Pass AI Proofreading Results Banner */}
      {proofreadSummary && (
        <div className="rounded-lg bg-emerald-500/5 border border-emerald-500/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="w-8 h-8 rounded-md bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Wand2 className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-200">
                  {t.workspace.proofread.reportTitle}
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                  {t.workspace.proofread.reviewedLabel}:{' '}
                  <strong className="font-mono">{proofreadSummary.reviewedCount}</strong> •{' '}
                  {t.workspace.proofread.correctedLabel}:{' '}
                  <strong className="font-mono">{proofreadSummary.correctedCount}</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {proofreadSummary.changes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowProofreadDetails(!showProofreadDetails)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/50"
                >
                  {showProofreadDetails
                    ? t.workspace.proofread.hideChanges
                    : `${t.workspace.proofread.showChanges} (${proofreadSummary.changes.length})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setProofreadSummary(null)}
                className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40"
              >
                {uiLang === 'ar' ? 'إغلاق' : 'Dismiss'}
              </button>
            </div>
          </div>

          {proofreadSummary.changes.length === 0 ? (
            <p className="text-xs text-emerald-800 dark:text-emerald-300">
              {t.workspace.proofread.noIssuesFound}
            </p>
          ) : (
            showProofreadDetails && (
              <div className="max-h-72 overflow-y-auto space-y-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/60">
                {proofreadSummary.changes.map((chg) => {
                  const matchingEntry = job.entries.find(
                    (e) => e.sequence === chg.sequence
                  );
                  return (
                    <div
                      key={chg.sequence}
                      className="p-3 rounded-md bg-white dark:bg-zinc-900 border border-emerald-200/80 dark:border-zinc-800 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            dir="auto"
                            className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                          >
                            {chg.reason}
                          </span>
                          {matchingEntry && (
                            <button
                              type="button"
                              onClick={() =>
                                persistEntryUpdates([
                                  {
                                    sequence: chg.sequence,
                                    translatedText: chg.previousTranslation,
                                    isEditedByUser: false,
                                  },
                                ])
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-sky-600 dark:hover:text-sky-400"
                            >
                              <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                              <span>{t.workspace.proofread.undoChange}</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleJumpToSequence(chg.sequence)}
                          className="font-mono tabular-nums font-bold text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          <bdi dir="ltr">#{chg.sequence}</bdi>
                        </button>
                      </div>

                      <div
                        dir="ltr"
                        className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1.5 items-stretch"
                      >
                        {/* ORIGINAL SUBTITLE COLUMN */}
                        <div
                          className={`p-2.5 rounded-md bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 flex flex-col justify-between text-start ${
                            putTranslationOnLeft ? 'md:order-2' : 'md:order-1'
                          }`}
                        >
                          <div>
                            <span
                              dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
                              className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1 text-start"
                            >
                              {uiLang === 'ar'
                                ? `النص الأصلي (${getLanguageName(
                                    job.detectedSourceLanguage || job.sourceLanguage,
                                    'ar'
                                  )})`
                                : `Original Subtitle (${getLanguageName(
                                    job.detectedSourceLanguage || job.sourceLanguage,
                                    'en'
                                  )})`}
                            </span>
                            <p
                              dir={isSourceRtl ? 'rtl' : 'ltr'}
                              className="text-zinc-800 dark:text-zinc-200 leading-relaxed text-xs sm:text-sm select-text"
                            >
                              {chg.originalText}
                            </p>
                          </div>
                        </div>

                        {/* REVISED & BEFORE TRANSLATION COLUMN */}
                        <div
                          dir={isTargetRtl ? 'rtl' : 'ltr'}
                          className={`space-y-2 flex flex-col justify-between text-start ${
                            putTranslationOnLeft ? 'md:order-1' : 'md:order-2'
                          }`}
                        >
                          <div className="p-2.5 rounded-md bg-emerald-500/10 border border-emerald-500/25">
                            <span
                              dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
                              className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-300 mb-1 text-start"
                            >
                              {uiLang === 'ar'
                                ? `الترجمة المصححة (${getLanguageName(job.targetLanguage, 'ar')})`
                                : `Corrected Translation (${getLanguageName(
                                    job.targetLanguage,
                                    'en'
                                  )})`}
                            </span>
                            <p
                              dir={isTargetRtl ? 'rtl' : 'ltr'}
                              className="font-semibold text-zinc-900 dark:text-zinc-50 leading-relaxed text-xs sm:text-sm select-text"
                            >
                              {chg.revisedTranslation}
                            </p>
                          </div>

                          <div className="p-2 rounded-md bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/50 dark:border-rose-900/40 text-[11px]">
                            <span
                              dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
                              className="block text-[10px] font-bold text-rose-600 dark:text-rose-400 mb-0.5 text-start"
                            >
                              {uiLang === 'ar'
                                ? 'الترجمة قبل التدقيق:'
                                : `${t.workspace.proofread.beforeLabel}:`}
                            </span>
                            <p
                              dir={isTargetRtl ? 'rtl' : 'ltr'}
                              className="text-zinc-600 dark:text-zinc-400 line-through opacity-80"
                            >
                              {chg.previousTranslation}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      )}

      {/* TAB 1: SYNCHRONIZED SIDE-BY-SIDE SUBTITLE EDITOR */}
      {activeTab === 'editor' && (
        <div className="space-y-4">
          {/* Docked Visual Subtitle Preview */}
          <SubtitlePreview
            entries={job.entries.map((e) => ({
              ...e,
              translatedText: draftEdits[e.sequence] ?? e.translatedText,
            }))}
            sourceLanguage={job.detectedSourceLanguage || job.sourceLanguage}
            targetLanguage={job.targetLanguage}
            selectedSequence={selectedSequence}
            onSelectSequence={setSelectedSequence}
          />

          {/* Search & Filter Bar */}
          <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute top-2.5 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={t.workspace.searchPlaceholder}
                className="w-full ps-9 pe-3 py-1.5 rounded-md text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleFilterChange('all')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold tabular-nums transition-colors ${
                  filterMode === 'all'
                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {t.workspace.filters.all} ({job.entries.length})
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('warnings')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold tabular-nums transition-colors ${
                  filterMode === 'warnings'
                    ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-zinc-950'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {t.workspace.filters.warnings} ({warningEntriesCount})
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('edited')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold tabular-nums transition-colors ${
                  filterMode === 'edited'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {t.workspace.filters.edited} ({editedEntriesCount})
              </button>

              <button
                type="button"
                onClick={() => handleFilterChange('untranslated')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold tabular-nums transition-colors ${
                  filterMode === 'untranslated'
                    ? 'bg-rose-600 text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {t.workspace.filters.untranslated} ({untranslatedEntriesCount})
              </button>
            </div>
          </div>

          <div ref={editorListTopRef} className="scroll-mt-4" />

          {/* Two-Panel Column Headers (Desktop: Arabic always Right, Latin/English always Left) */}
          <div
            dir="ltr"
            className="hidden lg:grid lg:grid-cols-2 gap-4 px-4 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
          >
            <div
              dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
              className={putTranslationOnLeft ? 'order-2 text-right' : 'order-1 text-left'}
            >
              {t.workspace.panels.originalHeader}
            </div>
            <div
              dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
              className={
                putTranslationOnLeft
                  ? 'order-1 text-left'
                  : isTargetRtl || uiLang === 'ar'
                    ? 'order-2 text-right'
                    : 'order-2 text-left'
              }
            >
              {t.workspace.panels.translatedHeader}
            </div>
          </div>

          {/* Synchronized Side-by-Side Subtitle Rows */}
          <div className="space-y-2.5">
            {filteredEntries.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900 rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 p-8 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                  {uiLang === 'ar'
                    ? 'لا توجد أسطر مطابقة للبحث أو الفلتر الحالي.'
                    : 'No subtitle lines match your current search or filter.'}
                </p>
                {(filterMode !== 'all' || searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      handleFilterChange('all');
                      handleSearchChange('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 transition-colors"
                  >
                    {uiLang === 'ar' ? 'إعادة ضبط الفلاتر' : 'Reset filters'}
                  </button>
                )}
              </div>
            ) : (
              paginatedEntries.map((entry) => {
              const currentText =
                draftEdits[entry.sequence] ?? entry.translatedText ?? '';
              const isSelected = selectedSequence === entry.sequence;
              const isEdited =
                entry.isEditedByUser || draftEdits[entry.sequence] !== undefined;
              const hasWarning =
                (entry.warnings && entry.warnings.length > 0) ||
                entry.status === 'warning';
              const isRegenerating = regeneratingSeq === entry.sequence;
              const alternatives = regenAlternatives[entry.sequence] || [];

              return (
                <div
                  key={entry.sequence}
                  id={`subtitle-row-${entry.sequence}`}
                  onClick={() => setSelectedSequence(entry.sequence)}
                  className={`rounded-lg border transition-colors p-3.5 sm:p-4 ${
                    isSelected
                      ? 'bg-sky-500/5 border-sky-500'
                      : hasWarning
                        ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-300 dark:border-amber-800/80'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-800/90 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div
                    dir="ltr"
                    className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start"
                  >
                    {/* ORIGINAL SUBTITLE PANEL */}
                    <div
                      dir={isSourceRtl ? 'rtl' : 'ltr'}
                      className={
                        putTranslationOnLeft
                          ? 'space-y-2 lg:order-2 lg:pl-4 lg:border-l border-zinc-200/80 dark:border-zinc-800/80'
                          : 'space-y-2 lg:order-1 lg:pr-4 lg:border-r border-zinc-200/80 dark:border-zinc-800/80'
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <bdi
                            dir="ltr"
                            className="px-2 py-0.5 rounded text-xs font-mono tabular-nums font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700"
                          >
                            #{entry.sequence}
                          </bdi>
                          <bdi
                            dir="ltr"
                            className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400"
                          >
                            {entry.startTime} → {entry.endTime}
                          </bdi>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {entry.speakerLabel && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20">
                              {entry.speakerLabel}
                            </span>
                          )}
                          {entry.formattingTags.length > 0 && (
                            <bdi
                              dir="ltr"
                              className="px-2 py-0.5 rounded text-[11px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-500"
                            >
                              {entry.formattingTags.join(' ')}
                            </bdi>
                          )}
                        </div>
                      </div>

                      <div
                        dir={isSourceRtl ? 'rtl' : 'ltr'}
                        className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800/80 text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed select-text text-start"
                      >
                        {entry.originalText}
                      </div>
                    </div>

                    {/* TRANSLATED SUBTITLE PANEL */}
                    <div
                      dir={uiLang === 'ar' ? 'rtl' : 'ltr'}
                      className={
                        putTranslationOnLeft
                          ? 'space-y-2 lg:order-1'
                          : 'space-y-2 lg:order-2'
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {/* Entry Toolbar on Right in RTL */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRegenPromptSeq(
                                regenPromptSeq === entry.sequence
                                  ? null
                                  : entry.sequence
                              );
                            }}
                            disabled={isRegenerating}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 hover:bg-sky-500/20 flex items-center gap-1 transition-colors"
                            title={t.workspace.entryActions.regenerate}
                          >
                            {isRegenerating ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wand2 className="w-3 h-3" strokeWidth={1.75} />
                            )}
                            <span>
                              {isRegenerating
                                ? t.workspace.entryActions.regenerating
                                : t.workspace.entryActions.regenerate}
                            </span>
                          </button>

                          {isEdited && entry.aiTranslatedText && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRestoreAiTranslation(entry);
                              }}
                              className="p-1.5 rounded-md text-zinc-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                              title={t.workspace.entryActions.restoreAi}
                            >
                              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyTranslation(entry.sequence, currentText);
                            }}
                            className="p-1.5 rounded-md text-zinc-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            title={t.workspace.entryActions.copy}
                          >
                            {copiedSequence === entry.sequence ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                            )}
                          </button>

                          {isEdited && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              {t.workspace.entryActions.editedBadge}
                            </span>
                          )}
                          {entry.isOmitted && !currentText.trim() && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                              {uiLang === 'ar'
                                ? 'مخفي عند التصدير (صوت تردد)'
                                : 'Hidden on export (filler sound)'}
                            </span>
                          )}
                          {hasWarning && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500/15 text-amber-800 dark:text-amber-300 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                              <bdi dir="auto">
                                {entry.warnings?.[0] || t.workspace.entryActions.warningBadge}
                              </bdi>
                            </span>
                          )}
                        </div>

                        {/* Sequence & Timestamp isolated LTR on the Left */}
                        <bdi dir="ltr" className="text-xs font-mono tabular-nums text-zinc-400">
                          #{entry.sequence} • {entry.startTime}
                        </bdi>
                      </div>

                      {/* Editable Subtitle Textarea */}
                      <textarea
                        dir={isTargetRtl ? 'rtl' : 'ltr'}
                        rows={Math.max(2, currentText.split('\n').length)}
                        value={currentText}
                        placeholder={
                          entry.isOmitted
                            ? uiLang === 'ar'
                              ? 'صوت تردد زائد (مثل Uh/Mm)، مخفي تلقائياً مثل نتفلكس، اكتب هنا إذا أردت إظهاره'
                              : 'Meaningless hesitation filler, hidden cleanly on export (type here to restore)'
                            : undefined
                        }
                        onChange={(e) =>
                          handleTextChange(entry.sequence, e.target.value)
                        }
                        onBlur={() => handleSingleEntryBlurSave(entry)}
                        className={`w-full p-3 rounded-md text-sm bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 focus:border-sky-500 focus:ring-1 focus:ring-sky-500/30 focus:outline-none text-zinc-900 dark:text-zinc-50 leading-relaxed resize-y ${
                          isTargetRtl ? 'font-arabic text-right' : 'text-left'
                        }`}
                      />

                      {/* Contextual Regeneration Drawer for this Line */}
                      {regenPromptSeq === entry.sequence && (
                        <div className="p-2.5 rounded-md bg-zinc-50 dark:bg-zinc-950/70 border border-sky-500/30 space-y-2">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={customLineInstruction}
                              onChange={(e) =>
                                setCustomLineInstruction(e.target.value)
                              }
                              placeholder={
                                t.workspace.entryActions.customPromptPlaceholder
                              }
                              className="flex-1 px-3 py-1.5 rounded-md text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:border-sky-500"
                            />
                            <button
                              type="button"
                              disabled={isRegenerating}
                              onClick={() =>
                                handleRegenerateEntry(
                                  entry.sequence,
                                  customLineInstruction
                                )
                              }
                              className="px-3 py-1.5 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 disabled:opacity-60 disabled:cursor-not-allowed text-white flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                            >
                              {isRegenerating ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>{t.workspace.entryActions.regenerating}</span>
                                </>
                              ) : (
                                <>
                                  <Wand2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>{t.workspace.entryActions.regenerate}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Inline Per-Line Regeneration Error */}
                      {regenErrorBySeq[entry.sequence] && (
                        <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 text-xs text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                            <span dir="auto" className="break-words">
                              {regenErrorBySeq[entry.sequence]}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {onOpenSettings &&
                              /api[\s_-]?key|401|403|unauthorized|aistudio|missing.*key/i.test(
                                regenErrorBySeq[entry.sequence]
                              ) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenSettings();
                                  }}
                                  className="px-2.5 py-1 rounded text-[11px] font-semibold bg-white dark:bg-zinc-900 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900/50"
                                >
                                  {t.nav.aiMissing}
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRegenErrorBySeq((prev) => {
                                  const next = { ...prev };
                                  delete next[entry.sequence];
                                  return next;
                                });
                              }}
                              className="font-bold underline"
                            >
                              {uiLang === 'ar' ? 'إغلاق' : 'Dismiss'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Alternative AI Phrasings if Regenerated */}
                      {alternatives.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <span className="text-[11px] font-semibold text-zinc-500">
                            {uiLang === 'ar'
                              ? 'بدائل سياقية مقترحة:'
                              : 'Suggested Contextual Alternatives:'}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {alternatives.map((alt, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => {
                                  handleTextChange(entry.sequence, alt);
                                  persistEntryUpdates([
                                    {
                                      sequence: entry.sequence,
                                      translatedText: alt,
                                      isEditedByUser: true,
                                    },
                                  ]);
                                }}
                                dir={isTargetRtl ? 'rtl' : 'ltr'}
                                className="px-2.5 py-1 rounded-md text-xs bg-zinc-100 dark:bg-zinc-800 hover:bg-sky-500/10 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 transition-colors"
                              >
                                {alt}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
            )}
          </div>

          {/* Pagination Controls */}
          {filteredEntries.length > 0 && (
            <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {uiLang === 'ar'
                  ? `عرض ${pageStartIndex + 1}–${Math.min(
                      pageStartIndex + PAGE_SIZE,
                      filteredEntries.length
                    )} من أصل ${filteredEntries.length} سطر (صفحة ${safeCurrentPage} من ${totalPages})`
                  : `Showing ${pageStartIndex + 1}–${Math.min(
                      pageStartIndex + PAGE_SIZE,
                      filteredEntries.length
                    )} of ${filteredEntries.length} lines (Page ${safeCurrentPage} of ${totalPages})`}
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 1}
                    onClick={() => handlePageChange(safeCurrentPage - 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                    <span>{uiLang === 'ar' ? 'السابق' : 'Prev'}</span>
                  </button>

                  {visiblePageNumbers.map((pageItem, idx) =>
                    pageItem === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-2 text-xs text-zinc-400 select-none"
                      >
                        ...
                      </span>
                    ) : (
                      <button
                        key={pageItem}
                        type="button"
                        onClick={() => handlePageChange(pageItem)}
                        aria-current={pageItem === safeCurrentPage ? 'page' : undefined}
                        className={`min-w-8 px-2.5 py-1.5 rounded-md font-mono tabular-nums text-xs font-semibold transition-colors ${
                          pageItem === safeCurrentPage
                            ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {pageItem}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() => handlePageChange(safeCurrentPage + 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <span>{uiLang === 'ar' ? 'التالي' : 'Next'}</span>
                    <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FULL VISUAL CINEMA PREVIEW */}
      {activeTab === 'preview' && (
        <SubtitlePreview
          entries={job.entries.map((e) => ({
            ...e,
            translatedText: draftEdits[e.sequence] ?? e.translatedText,
          }))}
          sourceLanguage={job.detectedSourceLanguage || job.sourceLanguage}
          targetLanguage={job.targetLanguage}
          selectedSequence={selectedSequence}
          onSelectSequence={setSelectedSequence}
        />
      )}

      {/* TAB 3: GLOBAL STORYLINE CONTEXT & PERSISTENT GLOSSARY */}
      {activeTab === 'context' && (
        <ContextProfileView
          contextProfile={job.contextProfile}
          glossary={job.glossary}
          onUpdateGlossary={handleUpdateGlossary}
          sourceLanguage={job.detectedSourceLanguage || job.sourceLanguage}
          targetLanguage={job.targetLanguage}
        />
      )}

      {/* TAB 4: 11-POINT QA VALIDATION REPORT */}
      {activeTab === 'validation' && (
        <ValidationReportView
          report={job.validationReport}
          onJumpToSequence={handleJumpToSequence}
        />
      )}
    </div>
  );
}
