// Provider registry & migration switch between Gemini and OpenAI.
//
// Migration path:
// 1. Develop/run with AI_PROVIDER=gemini (default).
// 2. When ready to migrate to OpenAI, set AI_PROVIDER=openai in Supabase secrets.
//    No client app update or code change is required.
// 3. Optionally set AI_FALLBACK_PROVIDER=openai (or gemini) only if you explicitly
//    want automatic fallback on upstream 503/504 outages.

import { ParseApiError } from '../errors.ts';
import { createGeminiProvider, DEFAULT_GEMINI_MODEL } from './gemini.ts';
import { createOpenAIProvider, DEFAULT_OPENAI_MODEL } from './openai.ts';
import type { ProviderName, ReceiptParserProvider } from './types.ts';

export type ProviderRegistryConfig = {
  primary: ReceiptParserProvider;
  fallback: ReceiptParserProvider | null;
};

function parseProviderName(raw: string | undefined): ProviderName | null {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'gemini' || normalized === 'openai') return normalized;
  return null;
}

function buildProvider(
  name: ProviderName,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): ReceiptParserProvider {
  if (name === 'gemini') {
    if (env.SB_REGION && env.GEMINI_PAID_DATA_PROCESSING !== 'true') {
      throw new ParseApiError('SCANNING_UNAVAILABLE');
    }
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new ParseApiError('SCANNING_UNAVAILABLE', 'Primary AI provider is not configured.');
    }
    return createGeminiProvider(
      {
        apiKey,
        model: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
        baseUrl: env.GEMINI_BASE_URL?.trim() || undefined,
      },
      fetchImpl,
    );
  }

  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new ParseApiError('SCANNING_UNAVAILABLE', 'Primary AI provider is not configured.');
  }
  return createOpenAIProvider(
    {
      apiKey,
      model: env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
      baseUrl: env.OPENAI_BASE_URL?.trim() || undefined,
    },
    fetchImpl,
  );
}

export function resolveProviders(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): ProviderRegistryConfig {
  const rawPrimary = env.AI_PROVIDER?.trim();
  const primaryName: ProviderName = rawPrimary ? (parseProviderName(rawPrimary) ?? (() => {
    throw new ParseApiError('SCANNING_UNAVAILABLE', 'Unsupported AI provider configuration.');
  })()) : 'gemini';

  const primary = buildProvider(primaryName, env, fetchImpl);

  const fallbackName = parseProviderName(env.AI_FALLBACK_PROVIDER);
  let fallback: ReceiptParserProvider | null = null;
  if (fallbackName && fallbackName !== primaryName) {
    try {
      fallback = buildProvider(fallbackName, env, fetchImpl);
    } catch {
      // Fallback is optional; ignore if its key is not configured.
      fallback = null;
    }
  }

  return { primary, fallback };
}
