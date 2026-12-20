// Module 1: Gemini API receipt parser provider.
// Uses the Gemini generateContent REST API directly via standard fetch
// with API key in the x-goog-api-key header (never in query parameters).

import { ParseApiError } from '../errors.ts';
import {
  GEMINI_RECEIPT_RESPONSE_SCHEMA,
  parseModelJsonText,
  RECEIPT_SYSTEM_PROMPT,
  RECEIPT_USER_PROMPT,
} from './prompt.ts';
import type { ProviderParseInput, ProviderParseOutput, ReceiptParserProvider } from './types.ts';

export type GeminiProviderConfig = {
  apiKey: string;
  model: string;
  baseUrl?: string;
};

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

type GeminiGenerateContentResponse = {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
};

function mapGeminiHttpError(status: number, retryAfterHeader: string | null): ParseApiError {
  if (status === 429) {
    const retryAfter = Number(retryAfterHeader);
    return new ParseApiError(
      'RATE_LIMITED',
      'Too many scan requests. Please try again later.',
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    );
  }
  if (status === 400) {
    return new ParseApiError('INVALID_IMAGE');
  }
  if (status === 401 || status === 403 || status === 404 || status >= 500) {
    return new ParseApiError('SCANNING_UNAVAILABLE');
  }
  return new ParseApiError('PARSE_FAILED');
}

export function createGeminiProvider(
  config: GeminiProviderConfig,
  fetchImpl: typeof fetch = fetch,
): ReceiptParserProvider {
  const baseUrl = (config.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`;

  return {
    name: 'gemini',

    async parse(input: ProviderParseInput, signal: AbortSignal): Promise<ProviderParseOutput> {
      const payload = {
        systemInstruction: {
          parts: [{ text: RECEIPT_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              { text: RECEIPT_USER_PROMPT },
              {
                inlineData: {
                  mimeType: input.image.mimeType,
                  data: input.image.base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RECEIPT_RESPONSE_SCHEMA,
        },
      };

      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.apiKey,
          },
          body: JSON.stringify(payload),
          signal,
        });
      } catch (error) {
        if (signal.aborted) {
          throw new ParseApiError('PARSE_TIMEOUT');
        }
        throw new ParseApiError('SCANNING_UNAVAILABLE');
      }

      if (!response.ok) {
        throw mapGeminiHttpError(response.status, response.headers.get('Retry-After'));
      }

      let data: GeminiGenerateContentResponse;
      try {
        data = (await response.json()) as GeminiGenerateContentResponse;
      } catch {
        throw new ParseApiError('PARSE_FAILED');
      }

      if (data.promptFeedback?.blockReason) {
        throw new ParseApiError('UNREADABLE_RECEIPT');
      }

      const candidate = data.candidates?.[0];
      if (!candidate) {
        throw new ParseApiError('PARSE_FAILED');
      }

      if (candidate.finishReason === 'SAFETY' || candidate.finishReason === 'RECITATION') {
        throw new ParseApiError('UNREADABLE_RECEIPT');
      }

      const textPart = candidate.content?.parts?.find(
        (part) => !part.thought && typeof part.text === 'string' && part.text.trim() !== '',
      );

      if (!textPart?.text) {
        throw new ParseApiError('PARSE_FAILED');
      }

      const { isReceipt, receipt } = parseModelJsonText(textPart.text);
      return { provider: 'gemini', isReceipt, receipt };
    },
  };
}
