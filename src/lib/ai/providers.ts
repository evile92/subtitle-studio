import dns from 'node:dns/promises';
import net from 'node:net';
import type { z } from 'zod';
import type { AIProviderType, UserClientAIConfig } from '@/types/subtitle';
import {
  isBlockedIpAddress,
  isExplicitLoopbackHost,
  isLocalLoopbackOptInEnabled,
  isPermittedLocalLoopbackBaseUrl,
  resolveSafeDeepSeekBaseUrl,
  validateCustomBaseUrl,
} from '@/lib/security/url-safety';
import type {
  AIGenerateRequest,
  AIGenerateResponse,
  AIProviderAdapter,
  ServerAIConfigState,
} from './types';
import { DEFAULT_MODELS, DEFAULT_MODEL_BY_PROVIDER } from './models';

export { DEFAULT_MODELS, DEFAULT_MODEL_BY_PROVIDER };

function maskKey(key?: string): string | undefined {
  if (!key || key.trim().length < 6) return undefined;
  const trimmed = key.trim();
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

/**
 * Resolves DNS right before outbound custom-endpoint requests to block DNS rebinding
 * to loopback, private, link-local, or cloud metadata IP addresses.
 */
async function assertSafeOutboundCustomUrl(rawUrl: string): Promise<string> {
  const safeBase = validateCustomBaseUrl(rawUrl);
  const parsed = new URL(safeBase);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');

  if (isLocalLoopbackOptInEnabled() && isExplicitLoopbackHost(host)) {
    return safeBase;
  }

  if (net.isIP(host) === 0) {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      throw new Error(`Unsafe Custom AI base URL: hostname "${host}" could not be resolved.`);
    }
    for (const record of records) {
      if (isBlockedIpAddress(record.address, false)) {
        throw new Error(
          `Unsafe Custom AI base URL: hostname "${host}" resolved to blocked internal/private IP "${record.address}".`
        );
      }
    }
  }

  return safeBase;
}

export function resolveAIConfig(): {
  provider: AIProviderType;
  model: string;
  apiKey: string;
  customBaseUrl: string;
  temperature: number;
  maxRetries: number;
  configuredSource: 'env' | 'none';
} {
  const provider = (process.env.AI_PROVIDER?.toLowerCase() as AIProviderType) || 'gemini';

  const defaultModel =
    DEFAULT_MODEL_BY_PROVIDER[provider] || DEFAULT_MODEL_BY_PROVIDER.gemini;
  const model = process.env.AI_MODEL || defaultModel;
  const temperature = Number(process.env.AI_TEMPERATURE || 0.2);
  const maxRetries = Number(process.env.AI_MAX_RETRIES || 3);
  const customBaseUrl = process.env.CUSTOM_AI_BASE_URL || 'https://api.openai.com/v1';

  let envKey = '';
  if (provider === 'gemini') envKey = process.env.GEMINI_API_KEY || '';
  else if (provider === 'deepseek') envKey = process.env.DEEPSEEK_API_KEY || '';
  else if (provider === 'openai') envKey = process.env.OPENAI_API_KEY || '';
  else if (provider === 'anthropic') envKey = process.env.ANTHROPIC_API_KEY || '';
  else if (provider === 'custom') envKey = process.env.CUSTOM_AI_API_KEY || process.env.OPENAI_API_KEY || '';

  const configuredSource: 'env' | 'none' = envKey ? 'env' : 'none';

  return {
    provider,
    model,
    apiKey: envKey,
    customBaseUrl,
    temperature,
    maxRetries,
    configuredSource,
  };
}

export function formatMissingApiKeyMessage(provider: AIProviderType): string {
  if (provider === 'gemini') {
    return 'Missing API key: paste a free Gemini API key (get one in ~1 min at https://aistudio.google.com/apikey) in AI & Settings to start translating.';
  }
  const providerLabels: Record<AIProviderType, string> = {
    gemini: 'Google Gemini',
    deepseek: 'DeepSeek',
    openai: 'OpenAI',
    anthropic: 'Anthropic Claude',
    custom: 'Custom / Local AI',
  };
  return `Missing API key for ${providerLabels[provider]}: paste your API key in AI & Settings (or switch to Gemini for a free key at https://aistudio.google.com/apikey) to start translating.`;
}

export function getPublicAIConfigState(): ServerAIConfigState {
  const resolved = resolveAIConfig();
  const isConfigured = Boolean(
    resolved.apiKey ||
      (resolved.provider === 'custom' &&
        isPermittedLocalLoopbackBaseUrl(resolved.customBaseUrl))
  );

  const missingConfigMessage = isConfigured
    ? undefined
    : formatMissingApiKeyMessage(resolved.provider);

  return {
    provider: resolved.provider,
    model: resolved.model,
    temperature: resolved.temperature,
    maxRetries: resolved.maxRetries,
    customBaseUrl: resolved.customBaseUrl,
    isConfigured,
    configuredSource: resolved.configuredSource,
    maskedKey: maskKey(resolved.apiKey),
    missingConfigMessage,
    availableModels: DEFAULT_MODELS,
  };
}

function unescapeJsonFragment(value: string): string {
  return value.replace(/\\([nrt"\\])/g, (_, ch: string) => {
    if (ch === 'n') return '\n';
    if (ch === 'r') return '\r';
    if (ch === 't') return '\t';
    if (ch === '"') return '"';
    return '\\';
  });
}

/**
 * Extracts valid JSON from an LLM response that might contain markdown code fences or prose around JSON.
 */
export function extractJsonFromResponse(raw: string): unknown {
  const trimmed = raw.trim();

  // Direct parse attempt
  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue to extraction strategies
  }

  // Extract from ```json ... ``` or ``` ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // Continue
    }
  }

  // Find outermost { ... } or [ ... ]
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      // Continue
    }
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    const candidate = trimmed.slice(firstBracket, lastBracket + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      // Continue
    }
  }

  // Safe trailing-comma repair attempt on the outermost { ... } candidate
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = trimmed.slice(firstBrace, lastBrace + 1);
    const repairedTrailingCommas = candidate.replace(/,\s*([}\]])/g, '$1');
    if (repairedTrailingCommas !== candidate) {
      try {
        return JSON.parse(repairedTrailingCommas);
      } catch {
        // Continue
      }
    }
  }

  // Fallback slice-based recovery for batch translation responses where an LLM produced
  // unescaped quotes inside "translatedText", included intermediate fields like
  // "speakerToAddressee", or truncated a trailing entry mid-stream.
  if (trimmed.includes('"sequence"') && trimmed.includes('"translatedText"')) {
    const sequenceMatches = Array.from(
      trimmed.matchAll(/"sequence"\s*:\s*"?(\d+)"?/g)
    );
    const recoveredTranslations: Array<{
      sequence: number;
      translatedText: string;
      speakerToAddressee?: string;
    }> = [];
    const seenSequences = new Set<number>();

    for (let i = 0; i < sequenceMatches.length; i++) {
      const seqMatch = sequenceMatches[i];
      const startIndex = seqMatch.index ?? 0;
      const nextIndex =
        i + 1 < sequenceMatches.length
          ? (sequenceMatches[i + 1].index ?? trimmed.length)
          : trimmed.length;
      const slice = trimmed.slice(startIndex, nextIndex);

      const seq = parseInt(seqMatch[1], 10);
      if (isNaN(seq) || seenSequences.has(seq)) continue;

      const textMatch = slice.match(
        /"translatedText"\s*:\s*"([\s\S]*?)"\s*(?=\}|,\s*"[a-zA-Z_]|\r?\n\s*\})/
      );
      if (!textMatch || !textMatch[1]) continue;

      const rawText = unescapeJsonFragment(textMatch[1]).trim();
      if (!rawText) continue;

      const speakerMatch = slice.match(
        /"speakerToAddressee"\s*:\s*"((?:[^"\\]|\\.)*)"/
      );
      const speakerVal = speakerMatch?.[1]
        ? unescapeJsonFragment(speakerMatch[1]).trim()
        : undefined;

      seenSequences.add(seq);
      recoveredTranslations.push({
        sequence: seq,
        translatedText: rawText,
        ...(speakerVal ? { speakerToAddressee: speakerVal } : {}),
      });
    }

    if (recoveredTranslations.length > 0) {
      return { translations: recoveredTranslations, newGlossaryTerms: [] };
    }
  }

  throw new Error(`Model response did not contain valid JSON. Raw excerpt: ${trimmed.slice(0, 180)}`);
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ConfigurableAIProviderAdapter implements AIProviderAdapter {
  readonly provider: AIProviderType;
  readonly model: string;
  private readonly apiKey: string;
  private readonly customBaseUrl: string;
  private readonly defaultTemp: number;
  private readonly defaultRetries: number;

  constructor(overrides?: {
    provider?: AIProviderType;
    model?: string;
    apiKey?: string;
    customBaseUrl?: string;
    temperature?: number;
    maxRetries?: number;
  }) {
    const resolved = resolveAIConfig();
    this.provider = overrides?.provider || resolved.provider;
    this.model = overrides?.model || resolved.model;
    this.apiKey = overrides?.apiKey ?? resolved.apiKey;
    const rawCustomBaseUrl = overrides?.customBaseUrl || resolved.customBaseUrl;
    this.customBaseUrl =
      this.provider === 'custom'
        ? validateCustomBaseUrl(rawCustomBaseUrl)
        : rawCustomBaseUrl;
    this.defaultTemp = overrides?.temperature ?? resolved.temperature;
    this.defaultRetries = overrides?.maxRetries ?? resolved.maxRetries;
  }

  isConfigured(): boolean {
    if (this.apiKey && this.apiKey.trim().length > 0) return true;
    // Allow local Ollama/vLLM endpoints only when explicitly enabled via ALLOW_LOCAL_AI_ENDPOINTS=true
    if (
      this.provider === 'custom' &&
      isPermittedLocalLoopbackBaseUrl(this.customBaseUrl)
    ) {
      return true;
    }
    return false;
  }

  getMissingConfigMessage(): string {
    return formatMissingApiKeyMessage(this.provider);
  }

  async generateText(request: AIGenerateRequest): Promise<AIGenerateResponse> {
    if (!this.isConfigured()) {
      throw new Error(this.getMissingConfigMessage());
    }

    const temperature = request.temperature ?? this.defaultTemp;

    if (this.provider === 'gemini') {
      return this.callGemini(request, temperature);
    }
    if (this.provider === 'anthropic') {
      return this.callAnthropic(request, temperature);
    }
    // DeepSeek, OpenAI, or Custom OpenAI-compatible
    const baseUrl =
      this.provider === 'deepseek'
        ? resolveSafeDeepSeekBaseUrl(this.customBaseUrl)
        : this.provider === 'openai'
          ? 'https://api.openai.com/v1'
          : validateCustomBaseUrl(this.customBaseUrl);
    return this.callOpenAICompatible(baseUrl, request, temperature);
  }

  async generateStructured<T>(
    request: AIGenerateRequest,
    schema: z.ZodType<T>,
    maxRetries?: number
  ): Promise<{ data: T; provider: AIProviderType; model: string }> {
    const retries = maxRetries ?? this.defaultRetries;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const res = await this.generateText({
          ...request,
          jsonMode: true,
        });

        const parsedJson = extractJsonFromResponse(res.content);
        const validated = schema.parse(parsedJson);
        return {
          data: validated,
          provider: res.provider,
          model: res.model,
        };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        // Do not retry non-transient configuration, authentication, or SSRF policy errors
        if (
          lastError.message.includes('Missing API key') ||
          lastError.message.includes('API_KEY_INVALID') ||
          lastError.message.includes('(403)') ||
          lastError.message.includes('401') ||
          lastError.message.includes('invalid_api_key') ||
          lastError.message.includes('Custom AI base URL') ||
          lastError.message.includes('Unsafe Custom AI base URL')
        ) {
          throw lastError;
        }
        if (attempt < retries) {
          const backoffMs = Math.min(4000, 600 * Math.pow(2, attempt - 1));
          await sleep(backoffMs);
        }
      }
    }

    throw new Error(
      `AI request failed after ${retries} attempts (${this.provider}/${this.model}): ${lastError?.message || 'Unknown error'}`
    );
  }

  private async callGemini(
    request: AIGenerateRequest,
    temperature: number
  ): Promise<AIGenerateResponse> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const buildBody = (includeSchema: boolean): Record<string, unknown> => ({
      systemInstruction: {
        parts: [{ text: request.systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: request.userPrompt }],
        },
      ],
      generationConfig: {
        temperature,
        ...(request.jsonMode ? { responseMimeType: 'application/json' } : {}),
        ...(includeSchema && request.jsonMode && request.responseSchema
          ? { responseSchema: request.responseSchema }
          : {}),
      },
    });

    let response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildBody(true)),
    });

    if (
      !response.ok &&
      response.status === 400 &&
      request.jsonMode &&
      request.responseSchema
    ) {
      await response.text().catch(() => '');
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildBody(false)),
      });
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Gemini API error (${response.status}): ${errText.slice(0, 300)}`);
    }

    const data = await response.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || '')
        .join('') || '';

    if (!text) {
      throw new Error('Gemini API returned an empty response.');
    }

    return {
      content: text,
      provider: 'gemini',
      model: this.model,
      usage: {
        promptTokens: data?.usageMetadata?.promptTokenCount,
        completionTokens: data?.usageMetadata?.candidatesTokenCount,
      },
    };
  }

  private async callOpenAICompatible(
    baseUrl: string,
    request: AIGenerateRequest,
    temperature: number
  ): Promise<AIGenerateResponse> {
    const verifiedBaseUrl =
      this.provider === 'custom' ? await assertSafeOutboundCustomUrl(baseUrl) : baseUrl;
    const url = `${verifiedBaseUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const body: Record<string, unknown> = {
      model: this.model,
      temperature,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userPrompt },
      ],
      ...(request.jsonMode &&
      (this.provider === 'openai' ||
        (this.provider === 'deepseek' &&
          (this.model.includes('chat') || this.model.includes('flash'))))
        ? { response_format: { type: 'json_object' } }
        : {}),
    };

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`${this.provider.toUpperCase()} API error (${response.status}): ${errText.slice(0, 300)}`);
    }

    const data = await response.json();
    const text = data?.choices?.[0]?.message?.content || '';
    if (!text) {
      throw new Error(`${this.provider.toUpperCase()} API returned an empty message content.`);
    }

    return {
      content: text,
      provider: this.provider,
      model: this.model,
      usage: {
        promptTokens: data?.usage?.prompt_tokens,
        completionTokens: data?.usage?.completion_tokens,
      },
    };
  }

  private async callAnthropic(
    request: AIGenerateRequest,
    temperature: number
  ): Promise<AIGenerateResponse> {
    const url = 'https://api.anthropic.com/v1/messages';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 8192,
        temperature,
        system: request.systemPrompt,
        messages: [{ role: 'user', content: request.userPrompt }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Anthropic API error (${response.status}): ${errText.slice(0, 300)}`);
    }

    const data = await response.json();
    const text =
      data?.content
        ?.map((block: { type?: string; text?: string }) => (block.type === 'text' ? block.text : ''))
        .join('') || '';

    if (!text) {
      throw new Error('Anthropic API returned an empty response.');
    }

    return {
      content: text,
      provider: 'anthropic',
      model: this.model,
      usage: {
        promptTokens: data?.usage?.input_tokens,
        completionTokens: data?.usage?.output_tokens,
      },
    };
  }
}

// Allow custom adapter injection for testing
let activeAdapterOverride: AIProviderAdapter | null = null;

export function setAIProviderAdapterOverride(adapter: AIProviderAdapter | null): void {
  activeAdapterOverride = adapter;
}

export function getAIProviderAdapter(): AIProviderAdapter {
  if (activeAdapterOverride) return activeAdapterOverride;
  return new ConfigurableAIProviderAdapter();
}

export function createAdapterFromUserConfig(
  userConfig?: Partial<UserClientAIConfig>
): ConfigurableAIProviderAdapter {
  if (
    userConfig &&
    userConfig.provider &&
    (userConfig.apiKey ||
      (userConfig.provider === 'custom' &&
        isPermittedLocalLoopbackBaseUrl(userConfig.customBaseUrl)))
  ) {
    return new ConfigurableAIProviderAdapter({
      provider: userConfig.provider,
      model: userConfig.model,
      apiKey: userConfig.apiKey,
      customBaseUrl: userConfig.customBaseUrl,
      temperature: userConfig.temperature,
      maxRetries: userConfig.maxRetries,
    });
  }
  return new ConfigurableAIProviderAdapter();
}

/**
 * Resolves a request-scoped AI adapter and validates custom endpoints against SSRF rules.
 */
export function resolveRequestAIAdapter(
  userConfig?: Partial<UserClientAIConfig>
): AIProviderAdapter {
  if (userConfig?.provider === 'custom' && userConfig.customBaseUrl) {
    validateCustomBaseUrl(userConfig.customBaseUrl);
  }
  if (
    userConfig?.provider &&
    (userConfig.apiKey?.trim() ||
      (userConfig.provider === 'custom' &&
        isPermittedLocalLoopbackBaseUrl(userConfig.customBaseUrl)))
  ) {
    return createAdapterFromUserConfig(userConfig);
  }
  return getAIProviderAdapter();
}
