'use client';

import React, { useState } from 'react';
import {
  SlidersHorizontal,
  ChevronDown,
  Check,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  TranslationPreferencesConfig,
  TranslationStyle,
} from '@/types/subtitle';

interface TranslationPreferencesProps {
  preferences: TranslationPreferencesConfig;
  onChangePreferences: (updated: TranslationPreferencesConfig) => void;
}

const STYLE_KEYS: TranslationStyle[] = [
  'natural',
  'professional',
  'cinematic',
  'informal',
  'formal',
];

const RULE_KEYS: Array<
  keyof Pick<
    TranslationPreferencesConfig,
    | 'preserveMeaning'
    | 'prioritizeNaturalDialogue'
    | 'preserveHumorAndSarcasm'
    | 'translateIdiomsByMeaning'
    | 'preserveProfanity'
    | 'preserveCulturalReferences'
    | 'maintainConsistentNames'
  >
> = [
  'preserveMeaning',
  'prioritizeNaturalDialogue',
  'preserveHumorAndSarcasm',
  'translateIdiomsByMeaning',
  'preserveProfanity',
  'preserveCulturalReferences',
  'maintainConsistentNames',
];

export function TranslationPreferences({
  preferences,
  onChangePreferences,
}: TranslationPreferencesProps) {
  const { uiLang, t } = useApp();
  const [isOpen, setIsOpen] = useState(false);

  const toggleRule = (key: (typeof RULE_KEYS)[number]) => {
    onChangePreferences({
      ...preferences,
      [key]: !preferences[key],
    });
  };

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200/90 dark:border-zinc-800/90 overflow-hidden transition-colors">
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={t.preferences.toggleButton}
        className="w-full p-4 text-start hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
      >
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/25 tabular-nums shrink-0">
              04
            </span>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50 truncate">
              {t.steps.step4Title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 text-sky-600 dark:text-sky-400 shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
            <ChevronDown
              className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          </div>
        </div>

        <div className="mt-2 space-y-1.5">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25">
            {t.preferences.styles[preferences.style].title}
          </span>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {t.preferences.defaultNote}
          </p>
        </div>
      </button>

      {isOpen && (
        <div className="px-4 pb-5 pt-3 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-5">
          {/* Translation Style Selector */}
          <div>
            <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200 mb-2">
              {t.preferences.styleLabel}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {STYLE_KEYS.map((styleKey) => {
                const active = preferences.style === styleKey;
                const info = t.preferences.styles[styleKey];
                return (
                  <button
                    key={styleKey}
                    type="button"
                    onClick={() =>
                      onChangePreferences({
                        ...preferences,
                        style: styleKey,
                      })
                    }
                    className={`p-2.5 rounded-md border text-start transition-colors ${
                      active
                        ? 'border-sky-600 dark:border-sky-500 bg-sky-500/10'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/50 hover:border-sky-500/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-900 dark:text-zinc-50">
                        {info.title}
                      </span>
                      {active && (
                        <span className="w-4 h-4 rounded-full bg-sky-600 dark:bg-sky-500 text-white dark:text-zinc-950 flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                      {info.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 7 Contextual Localization Rule Checkboxes */}
          <div>
            <label className="block text-xs font-bold text-zinc-800 dark:text-zinc-200 mb-2">
              {t.preferences.rulesTitle}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {RULE_KEYS.map((ruleKey) => {
                const checked = preferences[ruleKey];
                return (
                  <button
                    key={ruleKey}
                    type="button"
                    onClick={() => toggleRule(ruleKey)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-md border text-start transition-colors ${
                      checked
                        ? 'border-sky-500/40 bg-sky-500/5 text-zinc-900 dark:text-zinc-100'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                        checked
                          ? 'bg-sky-600 border-sky-600 dark:bg-sky-500 dark:border-sky-500 text-white dark:text-zinc-950'
                          : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" strokeWidth={2.5} />}
                    </div>
                    <span className="text-xs font-medium">
                      {t.preferences.rules[ruleKey]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chunking & Custom Translator Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5 pt-3 border-t border-zinc-200/80 dark:border-zinc-800/80">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                {t.preferences.batchSizeLabel}:{' '}
                <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400 font-bold">
                  {preferences.batchSize}
                </span>
              </label>
              <input
                type="range"
                min={10}
                max={60}
                step={5}
                value={preferences.batchSize}
                onChange={(e) =>
                  onChangePreferences({
                    ...preferences,
                    batchSize: Number(e.target.value),
                  })
                }
                className="w-full accent-sky-600 dark:accent-sky-500"
              />
              <div className="flex justify-between font-mono tabular-nums text-[11px] text-zinc-400 mt-0.5">
                <span>{uiLang === 'ar' ? '10 (دقة قصوى)' : '10 (High Detail)'}</span>
                <span>{uiLang === 'ar' ? '35 (متوازن)' : '35 (Balanced)'}</span>
                <span>{uiLang === 'ar' ? '60 (سريع)' : '60 (Fast)'}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                {t.preferences.overlapSizeLabel}:{' '}
                <bdi dir="ltr" className="font-mono tabular-nums text-sky-600 dark:text-sky-400 font-bold">
                  ±{preferences.contextOverlapSize}
                </bdi>
              </label>
              <input
                type="range"
                min={3}
                max={12}
                step={1}
                value={preferences.contextOverlapSize}
                onChange={(e) =>
                  onChangePreferences({
                    ...preferences,
                    contextOverlapSize: Number(e.target.value),
                  })
                }
                className="w-full accent-sky-600 dark:accent-sky-500"
              />
              <div className="flex justify-between font-mono tabular-nums text-[11px] text-zinc-400 mt-0.5">
                <span>{uiLang === 'ar' ? '±3 أسطر' : '±3 lines'}</span>
                <span>{uiLang === 'ar' ? '±6 أسطر' : '±6 lines'}</span>
                <span>{uiLang === 'ar' ? '±12 سطراً' : '±12 lines'}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                {t.preferences.customInstructionsLabel}
              </label>
              <input
                type="text"
                value={preferences.customInstructions || ''}
                onChange={(e) =>
                  onChangePreferences({
                    ...preferences,
                    customInstructions: e.target.value,
                  })
                }
                placeholder={t.preferences.customInstructionsPlaceholder}
                className="w-full px-3 py-2 rounded-md text-xs bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
