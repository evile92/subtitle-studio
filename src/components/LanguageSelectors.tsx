'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Check,
  ChevronDown,
  ArrowRightLeft,
  Languages,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  ARABIC_DIALECTS,
  getLanguageName,
  SUPPORTED_LANGUAGES,
} from '@/lib/languages';
import { ArabicDialect } from '@/types/subtitle';

interface LanguageSelectorsProps {
  sourceLanguage: string;
  onChangeSourceLanguage: (code: string) => void;
  detectedLanguage?: string;
  targetLanguage: string;
  onChangeTargetLanguage: (code: string) => void;
  arabicDialect: ArabicDialect;
  onChangeArabicDialect: (dialect: ArabicDialect) => void;
}

export function LanguageSelectors({
  sourceLanguage,
  onChangeSourceLanguage,
  detectedLanguage,
  targetLanguage,
  onChangeTargetLanguage,
  arabicDialect,
  onChangeArabicDialect,
}: LanguageSelectorsProps) {
  const { uiLang, t } = useApp();
  const [sourceOpen, setSourceOpen] = useState(false);
  const [targetOpen, setTargetOpen] = useState(false);
  const [sourceQuery, setSourceQuery] = useState('');
  const [targetQuery, setTargetQuery] = useState('');
  const [dialectOpen, setDialectOpen] = useState(false);

  const selectedDialect =
    ARABIC_DIALECTS.find((d) => d.id === arabicDialect) || ARABIC_DIALECTS[0];

  const filteredSourceLangs = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.nameEn.toLowerCase().includes(q) ||
        l.nameAr.includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [sourceQuery]);

  const filteredTargetLangs = useMemo(() => {
    const q = targetQuery.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.nameEn.toLowerCase().includes(q) ||
        l.nameAr.includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [targetQuery]);

  const swapLanguages = () => {
    const resolvedSource = sourceLanguage === 'auto' ? detectedLanguage || 'en' : sourceLanguage;
    onChangeSourceLanguage(targetLanguage);
    onChangeTargetLanguage(resolvedSource);
    if (resolvedSource === 'ar') {
      onChangeArabicDialect('msa');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200/90 dark:border-zinc-800/90 p-4 space-y-4">
        {/* STEP 2: SOURCE LANGUAGE SELECTOR */}
        <div className="relative">
          <div className="mb-2.5">
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/25 tabular-nums">
                02
              </span>
              <span>{t.steps.step2Title}</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t.steps.step2Desc}
            </p>
          </div>

          {/* Selected Source Trigger */}
          <button
            type="button"
            onClick={() => {
              setSourceOpen(!sourceOpen);
              setTargetOpen(false);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/60 hover:border-sky-500/70 dark:hover:border-sky-500/70 text-start transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Languages className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" strokeWidth={1.75} />
              <div className="truncate flex items-center gap-1.5">
                <span className="font-semibold text-xs sm:text-sm text-zinc-900 dark:text-zinc-50">
                  {getLanguageName(sourceLanguage, uiLang)}
                </span>
                {sourceLanguage === 'auto' && detectedLanguage && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                    {t.languages.detectedAs} {getLanguageName(detectedLanguage, uiLang)}
                  </span>
                )}
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-400 transition-transform shrink-0 ${
                sourceOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Quick Popular Source Language Pills */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onChangeSourceLanguage('auto')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                sourceLanguage === 'auto'
                  ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950 font-semibold'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              {t.languages.autoDetect}
            </button>
            {['en', 'ar', 'fr', 'es', 'de', 'tr', 'ja', 'ko'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeSourceLanguage(code)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  sourceLanguage === code
                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950 font-semibold'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {getLanguageName(code, uiLang)}
              </button>
            ))}
          </div>

          {/* Searchable Dropdown Menu */}
          {sourceOpen && (
            <div className="mt-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-2.5 z-30">
              <div className="relative mb-2">
                <Search className="w-4 h-4 text-zinc-400 absolute top-2.5 start-3" />
                <input
                  type="text"
                  value={sourceQuery}
                  onChange={(e) => setSourceQuery(e.target.value)}
                  placeholder={t.languages.searchPlaceholder}
                  className="w-full ps-9 pe-3 py-2 rounded-md text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:border-sky-500"
                  autoFocus
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1 pe-1">
                <button
                  type="button"
                  onClick={() => {
                    onChangeSourceLanguage('auto');
                    setSourceOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs sm:text-sm font-medium ${
                    sourceLanguage === 'auto'
                      ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span>{t.languages.autoDetect}</span>
                  {sourceLanguage === 'auto' && <Check className="w-4 h-4" />}
                </button>

                {filteredSourceLangs.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      onChangeSourceLanguage(lang.code);
                      setSourceOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs sm:text-sm ${
                      sourceLanguage === lang.code
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span>{uiLang === 'ar' ? lang.nameAr : lang.nameEn}</span>
                      <bdi dir="ltr" className="text-zinc-400 text-xs">
                        ({lang.nativeName})
                      </bdi>
                    </span>
                    {sourceLanguage === lang.code && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* HAIRLINE SWAP LANGUAGES DIVIDER */}
        <div className="relative flex items-center justify-center py-0.5">
          <div className="absolute inset-x-0 top-1/2 border-t border-zinc-200/80 dark:border-zinc-800" />
          <button
            type="button"
            onClick={swapLanguages}
            className="relative z-10 p-2 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-sky-600 dark:hover:text-sky-400 hover:border-sky-500/70 transition-colors"
            title="Swap Source and Target Languages"
            aria-label="Swap Source and Target Languages"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {/* STEP 3: TARGET LANGUAGE SELECTOR */}
        <div className="relative">
          <div className="mb-2.5">
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/25 tabular-nums">
                03
              </span>
              <span>{t.steps.step3Title}</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t.steps.step3Desc}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setTargetOpen(!targetOpen);
              setSourceOpen(false);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950/60 hover:border-sky-500/70 dark:hover:border-sky-500/70 text-start transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Languages className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
              <span className="font-semibold text-xs sm:text-sm text-zinc-900 dark:text-zinc-50 truncate">
                {getLanguageName(targetLanguage, uiLang)}
              </span>
              {targetLanguage === 'ar' && (
                <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
                  {uiLang === 'ar' ? 'محرك التعريب المتقدم' : 'Arabic Engine'}
                </span>
              )}
            </div>
            <ChevronDown
              className={`w-4 h-4 text-zinc-400 transition-transform shrink-0 ${
                targetOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Quick Popular Target Language Pills */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {['ar', 'en', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'tr', 'ja'].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  onChangeTargetLanguage(code);
                  if (code === 'ar' && !arabicDialect) {
                    onChangeArabicDialect('msa');
                  }
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  targetLanguage === code
                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950 font-semibold'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                {getLanguageName(code, uiLang)}
              </button>
            ))}
          </div>

          {targetOpen && (
            <div className="mt-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-2.5 z-30">
              <div className="relative mb-2">
                <Search className="w-4 h-4 text-zinc-400 absolute top-2.5 start-3" />
                <input
                  type="text"
                  value={targetQuery}
                  onChange={(e) => setTargetQuery(e.target.value)}
                  placeholder={t.languages.searchPlaceholder}
                  className="w-full ps-9 pe-3 py-2 rounded-md text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:border-sky-500"
                  autoFocus
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1 pe-1">
                {filteredTargetLangs.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      onChangeTargetLanguage(lang.code);
                      if (lang.code === 'ar') {
                        onChangeArabicDialect('msa');
                      }
                      setTargetOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs sm:text-sm ${
                      targetLanguage === lang.code
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span>{uiLang === 'ar' ? lang.nameAr : lang.nameEn}</span>
                      <bdi dir="ltr" className="text-zinc-400 text-xs">
                        ({lang.nativeName})
                      </bdi>
                    </span>
                    {targetLanguage === lang.code && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SPECIAL ARABIC VARIETY & DIALECT COLLAPSIBLE PANEL */}
      {targetLanguage === 'ar' && (
        <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200/90 dark:border-zinc-800/90 overflow-hidden transition-colors">
          <button
            type="button"
            onClick={() => setDialectOpen(!dialectOpen)}
            aria-expanded={dialectOpen}
            className="w-full p-4 text-start hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-50 truncate">
                {t.languages.arabicDialectTitle}
              </h3>
              <ChevronDown
                className={`w-4 h-4 text-sky-600 dark:text-sky-400 transition-transform shrink-0 ${
                  dialectOpen ? 'rotate-180' : ''
                }`}
              />
            </div>

            <div className="mt-2 space-y-1.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25">
                {uiLang === 'ar' ? selectedDialect.nameAr : selectedDialect.nameEn}
              </span>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {t.languages.arabicDialectDesc}
              </p>
            </div>
          </button>

          {dialectOpen && (
            <div className="px-4 pb-4 pt-3 border-t border-zinc-200/80 dark:border-zinc-800/80">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ARABIC_DIALECTS.map((dialect) => {
                  const isSelected = arabicDialect === dialect.id;
                  return (
                    <button
                      key={dialect.id}
                      type="button"
                      onClick={() => onChangeArabicDialect(dialect.id)}
                      className={`text-start p-2.5 rounded-md border transition-colors ${
                        isSelected
                          ? 'border-sky-600 dark:border-sky-500 bg-sky-500/10'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/50 hover:border-sky-500/60 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-50">
                          {uiLang === 'ar' ? dialect.nameAr : dialect.nameEn}
                        </span>
                        {isSelected && (
                          <span className="w-4 h-4 rounded-full bg-sky-600 dark:bg-sky-500 text-white dark:text-zinc-950 flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-sky-700 dark:text-sky-400 font-medium mt-0.5">
                        {dialect.nativeLabel}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                        {uiLang === 'ar' ? dialect.descriptionAr : dialect.descriptionEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
