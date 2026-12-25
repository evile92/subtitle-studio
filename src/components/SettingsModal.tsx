'use client';

import React, { useState } from 'react';
import {
  X,
  Settings,
  KeyRound,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Save,
  Server,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { DEFAULT_MODELS, DEFAULT_MODEL_BY_PROVIDER } from '@/lib/ai/models';
import { ServerAIConfigState } from '@/lib/ai/types';
import { AIProviderType } from '@/types/subtitle';
import { validateCustomBaseUrl } from '@/lib/security/url-safety';
import {
  applyUserConfigToAIState,
  loadStoredUserConfig,
  saveStoredUserConfig,
  StoredUserAIConfig,
} from '@/lib/storage/client-config';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  aiConfig: ServerAIConfigState | null;
  onConfigSaved: (updated: ServerAIConfigState) => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  aiConfig,
  onConfigSaved,
}: SettingsModalProps) {
  if (!isOpen) return null;

  return (
    <SettingsModalContent
      onClose={onClose}
      aiConfig={aiConfig}
      onConfigSaved={onConfigSaved}
    />
  );
}

function SettingsModalContent({
  onClose,
  aiConfig,
  onConfigSaved,
}: Omit<SettingsModalProps, 'isOpen'>) {
  const { uiLang, appName, setAppName } = useApp();

  const [initialSnapshot] = useState(() => {
    const stored = loadStoredUserConfig();
    const initialProvider = stored?.provider || aiConfig?.provider || 'deepseek';
    const initialModel =
      stored?.model ||
      aiConfig?.model ||
      DEFAULT_MODEL_BY_PROVIDER[initialProvider];
    const keys = stored?.apiKeys || {};

    return {
      provider: initialProvider,
      model: initialModel,
      customBaseUrl:
        stored?.customBaseUrl || aiConfig?.customBaseUrl || 'https://api.openai.com/v1',
      temperature: stored?.temperature ?? aiConfig?.temperature ?? 0.2,
      maxRetries: stored?.maxRetries ?? aiConfig?.maxRetries ?? 3,
      apiKeysMap: keys,
      apiKey: keys[initialProvider] || '',
      platformNameInput: appName,
    };
  });

  const [provider, setProvider] = useState<AIProviderType>(initialSnapshot.provider);
  const [model, setModel] = useState(initialSnapshot.model);
  const [apiKey, setApiKey] = useState(initialSnapshot.apiKey);
  const [apiKeysMap, setApiKeysMap] = useState<Partial<Record<AIProviderType, string>>>(
    initialSnapshot.apiKeysMap
  );
  const [customBaseUrl, setCustomBaseUrl] = useState(initialSnapshot.customBaseUrl);
  const [temperature] = useState(initialSnapshot.temperature);
  const [maxRetries] = useState(initialSnapshot.maxRetries);
  const [platformNameInput, setPlatformNameInput] = useState(
    initialSnapshot.platformNameInput
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const suggestedModels =
    aiConfig?.availableModels?.[provider] || DEFAULT_MODELS[provider] || [];

  const providerKeyLinks: Partial<
    Record<
      AIProviderType,
      { url: string; domain: string; name: string; arHint?: string; enLabel: string }
    >
  > = {
    gemini: {
      url: 'https://aistudio.google.com/apikey',
      domain: 'aistudio.google.com',
      name: 'Gemini',
      arHint: 'مجاني، نحو دقيقة واحدة',
      enLabel: 'Get a free Gemini key at aistudio.google.com (~1 min)',
    },
    deepseek: {
      url: 'https://platform.deepseek.com/api_keys',
      domain: 'platform.deepseek.com',
      name: 'DeepSeek',
      enLabel: 'Get a DeepSeek key at platform.deepseek.com',
    },
    openai: {
      url: 'https://platform.openai.com/api-keys',
      domain: 'platform.openai.com',
      name: 'OpenAI',
      enLabel: 'Get an OpenAI key at platform.openai.com',
    },
    anthropic: {
      url: 'https://console.anthropic.com/settings/keys',
      domain: 'console.anthropic.com',
      name: 'Claude',
      enLabel: 'Get a Claude key at console.anthropic.com',
    },
  };
  const activeKeyLink = providerKeyLinks[provider];

  const handleProviderChange = (nextProvider: AIProviderType) => {
    setErrorMessage(null);
    setSaveMessage(null);
    const updatedMap: Partial<Record<AIProviderType, string>> = {
      ...apiKeysMap,
      [provider]: apiKey.trim(),
    };
    setApiKeysMap(updatedMap);

    setProvider(nextProvider);

    const defaultForNext =
      aiConfig?.availableModels?.[nextProvider]?.[0] ||
      DEFAULT_MODELS[nextProvider]?.[0];
    if (defaultForNext) {
      setModel(defaultForNext);
    }

    setApiKey(updatedMap[nextProvider] || '');
  };

  const handleApiKeyChange = (val: string) => {
    setErrorMessage(null);
    setSaveMessage(null);
    setApiKey(val);
    setApiKeysMap((prev) => ({
      ...prev,
      [provider]: val,
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSaveMessage(null);

    let normalizedCustomUrl: string | undefined;
    if (provider === 'custom') {
      try {
        normalizedCustomUrl = validateCustomBaseUrl(customBaseUrl, {
          allowLocalLoopback: true,
        });
        setCustomBaseUrl(normalizedCustomUrl);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : uiLang === 'ar'
              ? 'رابط الخادم المخصص غير صالح أو غير مسموح به.'
              : 'Custom base URL is invalid or blocked.'
        );
        return;
      }
    }

    const cleanedKeys: Partial<Record<AIProviderType, string>> = {};
    for (const [k, v] of Object.entries({ ...apiKeysMap, [provider]: apiKey })) {
      if (typeof v === 'string' && v.trim()) {
        cleanedKeys[k as AIProviderType] = v.trim();
      }
    }

    const newStoredConfig: StoredUserAIConfig = {
      provider,
      model: model.trim() || DEFAULT_MODEL_BY_PROVIDER[provider],
      customBaseUrl: normalizedCustomUrl,
      temperature,
      maxRetries,
      apiKeys: cleanedKeys,
    };

    setAppName(platformNameInput);
    saveStoredUserConfig(newStoredConfig);

    const updatedState = applyUserConfigToAIState(aiConfig, newStoredConfig);
    onConfigSaved(updatedState);

    setSaveMessage(
      uiLang === 'ar'
        ? 'تم حفظ مفتاحك وإعدادات النموذج في متصفحك فقط بنجاح. لم يتم إرسال أي مفتاح إلى الخادم، والمنصة جاهزة للترجمة!'
        : 'Settings and API key saved securely in your browser only. No keys were sent to the server, and you are ready to translate!'
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-xl bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25 flex items-center justify-center">
              <Settings className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-50">
                {uiLang === 'ar'
                  ? 'إعدادات الذكاء الاصطناعي والمنصة'
                  : 'AI Provider & Platform Settings'}
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {uiLang === 'ar'
                  ? 'مفتاحك يُحفظ بأمان في متصفحك الخاص فقط (BYOK) ولا يتم تخزينه أو كشفه لأي شخص آخر'
                  : 'Your API key is stored safely in your own browser (BYOK) and never saved on the server'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Current Status Banner */}
          <div
            className={`p-3.5 rounded-md border flex items-start gap-2.5 text-xs ${
              aiConfig?.isConfigured
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            {aiConfig?.isConfigured ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} />
            )}
            <div className="flex-1">
              {aiConfig?.isConfigured ? (
                uiLang === 'ar' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>المزود النشط ومفتاح الاتصال:</span>
                    <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                      <bdi dir="ltr">
                        <strong>{aiConfig.provider.toUpperCase()}</strong> ({aiConfig.model}) •{' '}
                        {aiConfig.maskedKey || 'Configured'}
                      </bdi>
                      <span>
                        (
                        <bdi dir="auto">
                          {aiConfig.configuredSource === 'client-browser'
                            ? 'متصفحك الخاص'
                            : aiConfig.configuredSource}
                        </bdi>
                        )
                      </span>
                    </span>
                  </div>
                ) : (
                  <span>
                    Active Provider: <strong>{aiConfig.provider.toUpperCase()}</strong> (
                    {aiConfig.model}) • Key:{' '}
                    <code className="font-mono">{aiConfig.maskedKey || 'Configured'}</code> (Source:{' '}
                    {aiConfig.configuredSource})
                  </span>
                )
              ) : (
                <span>
                  {uiLang === 'ar'
                    ? 'لم يتم ربط أي مفتاح ذكاء اصطناعي بعد. الصق مفتاح Gemini مجاني أو مفتاح DeepSeek / OpenAI / Claude بالأسفل لبدء الترجمة.'
                    : 'No AI key connected yet. Paste a free Gemini key or a DeepSeek, OpenAI, or Claude key below to start translating.'}
                </span>
              )}
            </div>
          </div>

          {/* BYOK Security Notice */}
          <div className="p-3 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" strokeWidth={1.75} />
            <span>
              {uiLang === 'ar'
                ? 'نظام Bring Your Own Key (BYOK): تكلفة الترجمة تُحسب على حسابك الشخصي في المزود فقط، ولا يتحمل صاحب الموقع أي تكاليف ولا يطّلع أحد على مفتاحك.'
                : 'Bring Your Own Key (BYOK): Costs are billed strictly to your personal provider account, ensuring privacy and zero shared costs.'}
            </span>
          </div>

          {/* Configurable Platform Name */}
          <div>
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
              {uiLang === 'ar' ? 'اسم المنصة (قابل للتخصيص)' : 'Configurable Platform Name'}
            </label>
            <input
              type="text"
              value={platformNameInput}
              onChange={(e) => setPlatformNameInput(e.target.value)}
              placeholder="Subtitle Studio"
              className="w-full px-3 py-2 rounded-md text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 outline-hidden focus:border-sky-500"
            />
          </div>

          {/* AI Provider Selector */}
          <div>
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
              <span>{uiLang === 'ar' ? 'مزود الذكاء الاصطناعي' : 'AI Model Provider'}</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {(
                [
                  { id: 'deepseek', label: 'DeepSeek' },
                  { id: 'gemini', label: 'Google Gemini' },
                  { id: 'openai', label: 'OpenAI' },
                  { id: 'anthropic', label: 'Anthropic Claude' },
                  { id: 'custom', label: 'Custom / Local' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleProviderChange(p.id)}
                  className={`py-2 px-2.5 rounded-md text-xs font-semibold border transition-colors ${
                    provider === p.id
                      ? 'border-sky-600 dark:border-sky-500 bg-sky-500/10 text-sky-800 dark:text-sky-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  {p.id === 'deepseek' && uiLang === 'ar' ? 'DeepSeek (ديب سيك)' : p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Model Name Selector + Custom Input */}
          <div>
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
              {uiLang === 'ar' ? 'اسم النموذج (Model)' : 'AI Model Name'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="e.g. deepseek-flash, deepseek-chat, or gemini-3.1-flash-lite"
              className="w-full px-3 py-2 rounded-md text-xs sm:text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 font-mono outline-hidden focus:border-sky-500"
            />
            {suggestedModels.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {suggestedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModel(m)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      model === m
                        ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-zinc-950 font-semibold'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Custom Base URL for OpenAI-Compatible Endpoint */}
          {provider === 'custom' && (
            <div>
              <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                <span>
                  {uiLang === 'ar' ? (
                    <>
                      رابط خادم متوافق مع{' '}
                      <bdi dir="ltr">OpenAI (OpenRouter / DeepSeek / Ollama)</bdi>
                    </>
                  ) : (
                    'OpenAI-Compatible Base URL (OpenRouter / DeepSeek / Ollama)'
                  )}
                </span>
              </label>
              <input
                type="url"
                dir="ltr"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder="https://api.deepseek.com/v1 or http://localhost:11434/v1"
                className="w-full px-3 py-2 rounded-md text-xs sm:text-sm font-mono bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 outline-hidden focus:border-sky-500"
              />
            </div>
          )}

          {/* API Key Input */}
          <div>
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" strokeWidth={1.75} />
                <span>
                  {uiLang === 'ar'
                    ? `مفتاح API لمزود ${provider.toUpperCase()} (خاص بك ويُحفظ في متصفحك)`
                    : `${provider.toUpperCase()} API Key (Private & Stored in Browser)`}
                </span>
              </span>
              {apiKeysMap[provider] && (
                <span className="text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                  {uiLang === 'ar' ? 'محفوظ في متصفحك' : 'Saved in browser'}
                </span>
              )}
            </label>
            <input
              type="password"
              dir="ltr"
              value={apiKey}
              onChange={(e) => handleApiKeyChange(e.target.value)}
              placeholder={
                apiKeysMap[provider]
                  ? '••••••••••••••••••••••••••••••••'
                  : provider === 'deepseek'
                  ? 'sk-...'
                  : 'Enter your API key'
              }
              className="w-full px-3 py-2 rounded-md text-xs sm:text-sm font-mono bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-50 outline-hidden focus:border-sky-500"
            />
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {uiLang === 'ar'
                ? 'يتم استخدام هذا المفتاح لترجماتك فقط ولا يتم تخزينه على الخادم، مما يضمن أمان حسابك وحفظ استهلاكك الشخصي.'
                : 'This key is sent transiently in memory for your translations and is never stored on the server.'}
            </p>
            {activeKeyLink && (
              <a
                href={activeKeyLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                <span>
                  {uiLang === 'ar' ? (
                    <>
                      احصل على مفتاح <bdi dir="ltr">{activeKeyLink.name}</bdi> من{' '}
                      <bdi dir="ltr">{activeKeyLink.domain}</bdi>
                      {activeKeyLink.arHint ? ` (${activeKeyLink.arHint})` : ''}
                    </>
                  ) : (
                    activeKeyLink.enLabel
                  )}
                </span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            )}
          </div>

          {errorMessage && (
            <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <bdi dir="auto">{errorMessage}</bdi>
            </div>
          )}

          {saveMessage && (
            <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{saveMessage}</span>
            </div>
          )}

          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              {uiLang === 'ar' ? 'إغلاق' : 'Close'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-zinc-950 flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{uiLang === 'ar' ? 'حفظ الإعدادات' : 'Save Configuration'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
