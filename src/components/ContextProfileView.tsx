'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Users,
  Film,
  Plus,
  Trash2,
  CheckCircle2,
  MessageSquareQuote,
  GitBranch,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { isRtlLanguage } from '@/lib/languages';
import { GlobalContextProfile, GlossaryItem } from '@/types/subtitle';

interface ContextProfileViewProps {
  contextProfile?: GlobalContextProfile;
  glossary: GlossaryItem[];
  onUpdateGlossary: (updated: GlossaryItem[]) => Promise<void>;
  sourceLanguage?: string;
  targetLanguage?: string;
}

export function ContextProfileView({
  contextProfile,
  glossary,
  onUpdateGlossary,
  sourceLanguage,
  targetLanguage,
}: ContextProfileViewProps) {
  const { uiLang, t } = useApp();
  const isSourceRtl = isRtlLanguage(sourceLanguage || 'en');
  const isTargetRtl = isRtlLanguage(targetLanguage || 'ar');
  const putTargetOnLeft = isSourceRtl && !isTargetRtl;
  const firstIsTarget = (uiLang === 'ar') !== putTargetOnLeft;
  const [newSource, setNewSource] = useState('');
  const [newTarget, setNewTarget] = useState('');
  const [newCategory, setNewCategory] = useState<GlossaryItem['category']>('terminology');
  const [isSaving, setIsSaving] = useState(false);

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSource.trim() || !newTarget.trim()) return;
    setIsSaving(true);
    try {
      const added: GlossaryItem = {
        id: `manual-${Date.now()}`,
        sourceTerm: newSource.trim(),
        targetTerm: newTarget.trim(),
        category: newCategory,
      };
      await onUpdateGlossary([...glossary, added]);
      setNewSource('');
      setNewTarget('');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveTerm = async (id: string) => {
    setIsSaving(true);
    try {
      await onUpdateGlossary(glossary.filter((g) => g.id !== id));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Global Storyline & Narrative Summary Card */}
      {contextProfile && (
        <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25 flex items-center justify-center shrink-0">
                <Film className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                  {t.workspace.context.storylineTitle}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {uiLang === 'ar'
                    ? `تم تحليل ${contextProfile.analyzedEntryCount} من أصل ${contextProfile.totalEntriesInFile} مقطعاً (${contextProfile.analysisPassCount} مراحل تحليل)`
                    : `${contextProfile.analyzedEntryCount} / ${contextProfile.totalEntriesInFile} entries analyzed (${contextProfile.analysisPassCount} pass${contextProfile.analysisPassCount > 1 ? 'es' : ''})`}
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t.workspace.context.analyzedBadge}
            </span>
          </div>

          <div className="p-4 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/70 dark:border-zinc-800">
            <p
              dir="auto"
              className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed text-start"
            >
              {contextProfile.subjectAndStoryline}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="p-3.5 rounded-md bg-zinc-50/70 dark:bg-zinc-950/40 border border-zinc-200/70 dark:border-zinc-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 block mb-1">
                {t.workspace.context.genreLabel}
              </span>
              <p dir="auto" className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 text-start">
                {contextProfile.narrativeContextAndGenre}
              </p>
            </div>

            <div className="p-3.5 rounded-md bg-zinc-50/70 dark:bg-zinc-950/40 border border-zinc-200/70 dark:border-zinc-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 block mb-1">
                {t.workspace.context.toneLabel}
              </span>
              <p dir="auto" className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 text-start">
                {contextProfile.overallTone}
              </p>
            </div>

            <div className="p-3.5 rounded-md bg-zinc-50/70 dark:bg-zinc-950/40 border border-zinc-200/70 dark:border-zinc-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 block mb-1">
                {t.workspace.context.speechPatternsLabel}
              </span>
              <p dir="auto" className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 text-start">
                {contextProfile.speechPatternsSummary}
              </p>
            </div>
          </div>

          {/* Plot Developments */}
          {contextProfile.plotDevelopments.length > 0 && (
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-2 mb-2.5">
                <GitBranch className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                <span>{t.workspace.context.plotPointsTitle}</span>
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {contextProfile.plotDevelopments.map((pt, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/70 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 flex items-start gap-2.5"
                  >
                    <span className="font-mono tabular-nums px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/20 font-semibold text-[11px] shrink-0">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span dir="auto" className="text-start flex-1">{pt}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Character Profiles & Gender Agreement Map (Arabic on Right, Latin/English on Left) */}
          {contextProfile.characters.length > 0 && (
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-2 mb-2.5">
                <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                <span>{t.workspace.context.charactersTitle}</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {contextProfile.characters.map((char, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 space-y-1.5"
                  >
                    <div
                      dir="ltr"
                      className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-200/70 dark:border-zinc-800"
                    >
                      {putTargetOnLeft ? (
                        <>
                          {/* Left: Target Name (LTR) */}
                          <bdi
                            dir="ltr"
                            className="font-bold text-sm text-sky-700 dark:text-sky-400 truncate"
                          >
                            {char.translatedName}
                          </bdi>

                          {/* Right: Source Arabic Name (RTL) & Gender Badge */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 shrink-0">
                              {char.gender}
                            </span>
                            <bdi
                              dir="rtl"
                              className="font-semibold text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 truncate"
                            >
                              {char.name}
                            </bdi>
                          </div>
                        </>
                      ) : (
                        <>
                          {/* Left: Source Name & Gender Badge */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <bdi
                              dir={isSourceRtl ? 'rtl' : 'ltr'}
                              className="font-semibold text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 truncate"
                            >
                              {char.name}
                            </bdi>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 shrink-0">
                              {char.gender}
                            </span>
                          </div>

                          {/* Right: Target Translated Name */}
                          <bdi
                            dir={isTargetRtl ? 'rtl' : 'ltr'}
                            className="font-bold text-sm text-sky-700 dark:text-sky-400 truncate"
                          >
                            {char.translatedName}
                          </bdi>
                        </>
                      )}
                    </div>

                    <p dir="auto" className="text-xs font-medium text-zinc-600 dark:text-zinc-400 text-start">
                      {char.role} ({char.formalityLevel})
                    </p>
                    <p dir="auto" className="text-xs text-zinc-500 dark:text-zinc-400 text-start">
                      {char.personalityAndTone}
                    </p>
                    <p dir="auto" className="text-[11px] text-sky-700 dark:text-sky-400 pt-1.5 border-t border-zinc-200/60 dark:border-zinc-800 text-start">
                      {char.relationships}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Detected Idioms, Sarcasm & Nuances */}
          {contextProfile.idiomsAndNuances.length > 0 && (
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-2 mb-2.5">
                <MessageSquareQuote className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                <span>{t.workspace.context.idiomsTitle}</span>
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {contextProfile.idiomsAndNuances.map((nuance, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-md bg-sky-500/5 border border-sky-500/25 space-y-1.5"
                  >
                    <div
                      dir="ltr"
                      className="flex items-center justify-between gap-2"
                    >
                      <bdi
                        dir={isSourceRtl ? 'rtl' : 'ltr'}
                        className="font-semibold text-xs sm:text-sm text-zinc-900 dark:text-zinc-50"
                      >
                        &ldquo;{nuance.originalExpression}&rdquo;
                      </bdi>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-sky-500/15 text-sky-800 dark:text-sky-300">
                        {nuance.type}
                      </span>
                    </div>
                    <p dir="auto" className="text-xs text-zinc-600 dark:text-zinc-300 text-start">
                      <strong>{uiLang === 'ar' ? 'المعنى المقصود:' : 'Meaning:'}</strong>{' '}
                      {nuance.intendedMeaning}
                    </p>
                    <p dir="auto" className="text-xs text-emerald-700 dark:text-emerald-400 text-start">
                      <strong>{uiLang === 'ar' ? 'الترجمة السياقية:' : 'Strategy:'}</strong>{' '}
                      {nuance.recommendedTranslationStrategy}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Persistent Translation Glossary Manager */}
      <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
            <span>
              {t.workspace.context.glossaryTitle}{' '}
              <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                ({glossary.length})
              </span>
            </span>
          </h3>
        </div>

        {/* Add Custom Glossary Entry Form */}
        <form
          onSubmit={handleAddTerm}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800"
        >
          {(() => {
            const targetInput = (
              <input
                key="target"
                type="text"
                dir={isTargetRtl ? 'rtl' : 'ltr'}
                value={newTarget}
                onChange={(e) => setNewTarget(e.target.value)}
                placeholder={
                  isTargetRtl
                    ? uiLang === 'ar'
                      ? 'الترجمة العربية المعتمدة (مثال: إيلينا فانس)'
                      : 'Target Translation (e.g. إيلينا فانس)'
                    : uiLang === 'ar'
                      ? 'الترجمة المعتمدة (مثال: Elena Vance)'
                      : 'Target Translation (e.g. Elena Vance)'
                }
                className={`px-3 py-2 rounded-md text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-50 ${
                  isTargetRtl ? 'text-right' : 'text-left'
                } focus:outline-none focus:border-sky-500`}
              />
            );
            const sourceInput = (
              <input
                key="source"
                type="text"
                dir={isSourceRtl ? 'rtl' : 'ltr'}
                value={newSource}
                onChange={(e) => setNewSource(e.target.value)}
                placeholder={
                  isSourceRtl
                    ? uiLang === 'ar'
                      ? 'المصطلح الأصلي (مثال: إيلينا فانس)'
                      : 'Original Term (e.g. إيلينا فانس)'
                    : uiLang === 'ar'
                      ? 'المصطلح الأصلي (e.g. Elena Vance)'
                      : 'Original Term (e.g. Elena Vance)'
                }
                className={`px-3 py-2 rounded-md text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-50 ${
                  isSourceRtl ? 'text-right' : 'text-left'
                } focus:outline-none focus:border-sky-500`}
              />
            );
            return firstIsTarget
              ? [targetInput, sourceInput]
              : [sourceInput, targetInput];
          })()}
          <select
            value={newCategory}
            onChange={(e) =>
              setNewCategory(e.target.value as GlossaryItem['category'])
            }
            className="px-3 py-2 rounded-md text-xs bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:border-sky-500"
          >
            <option value="character">
              {uiLang === 'ar' ? 'اسم شخصية' : 'Character Name'}
            </option>
            <option value="location">
              {uiLang === 'ar' ? 'موقع / مكان' : 'Location'}
            </option>
            <option value="organization">
              {uiLang === 'ar' ? 'منظمة / جهة' : 'Organization'}
            </option>
            <option value="terminology">
              {uiLang === 'ar' ? 'مصطلح متكرر' : 'Terminology'}
            </option>
            <option value="idiom">
              {uiLang === 'ar' ? 'تعبير اصطلاحي' : 'Idiom / Expression'}
            </option>
            <option value="recurring_phrase">
              {uiLang === 'ar' ? 'عبارة متكررة' : 'Recurring Phrase'}
            </option>
          </select>
          <button
            type="submit"
            disabled={isSaving || !newSource.trim() || !newTarget.trim()}
            className="px-4 py-2 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{t.workspace.context.addGlossaryTerm}</span>
          </button>
        </form>

        {/* Glossary Cards: Latin/English on Left, Arabic on Right */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {glossary.map((item) => (
            <div
              key={item.id}
              dir="ltr"
              className="p-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 flex items-center justify-between gap-2"
            >
              {putTargetOnLeft ? (
                <>
                  {/* Left side: Delete button + Target Term (LTR) */}
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleRemoveTerm(item.id)}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 transition-colors"
                      title="Remove glossary term"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                    <div className="min-w-0 text-left">
                      <bdi
                        dir="ltr"
                        className="text-xs sm:text-sm font-bold text-sky-700 dark:text-sky-400 block truncate"
                      >
                        {item.targetTerm}
                      </bdi>
                      {item.contextNotes && (
                        <span
                          dir="auto"
                          className="text-[11px] text-zinc-500 block truncate max-w-[140px]"
                        >
                          {item.contextNotes}
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="text-zinc-400 shrink-0">←</span>

                  {/* Right side: Source Arabic Term (RTL) + Category */}
                  <div className="min-w-0 text-right">
                    <bdi
                      dir="rtl"
                      className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block truncate"
                    >
                      {item.sourceTerm}
                    </bdi>
                    <span className="text-[10px] font-mono uppercase font-semibold px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 inline-block mt-0.5">
                      {item.category}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  {/* Left side: Delete button + Original Term */}
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleRemoveTerm(item.id)}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 transition-colors"
                      title="Remove glossary term"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                    <div className="min-w-0 text-left">
                      <bdi
                        dir={isSourceRtl ? 'rtl' : 'ltr'}
                        className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block truncate"
                      >
                        {item.sourceTerm}
                      </bdi>
                      <span className="text-[10px] font-mono uppercase font-semibold px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 inline-block mt-0.5">
                        {item.category}
                      </span>
                    </div>
                  </div>

                  <span className="text-zinc-400 shrink-0">→</span>

                  {/* Right side: Translated Term */}
                  <div className="min-w-0 text-right">
                    <bdi
                      dir={isTargetRtl ? 'rtl' : 'ltr'}
                      className="text-xs sm:text-sm font-bold text-sky-700 dark:text-sky-400 block truncate"
                    >
                      {item.targetTerm}
                    </bdi>
                    {item.contextNotes && (
                      <span
                        dir="auto"
                        className="text-[11px] text-zinc-500 block truncate max-w-[140px]"
                      >
                        {item.contextNotes}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
