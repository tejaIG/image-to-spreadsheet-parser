// Module 2: OpenAI API receipt parser provider.
// Uses the OpenAI Chat Completions REST API with strict json_schema output
// and `store: false` so OpenAI does not retain request/response payloads.

import { ParseApiError } from '../errors.ts';
import {
  OPENAI_RECEIPT_JSON_SCHEMA,
  parseModelJsonText,
  RECEIPT_SYSTEM_PROMPT,
  RECEIPT_USER_PROMPT,
} from './prompt.ts';
import type { ProviderParseInput, ProviderParseOutput, ReceiptParserProvider } from './types.ts';

export type OpenAIProviderConfig = {
  apiKey: string;
  model: string;
  baseUrl?: string;
};

export const DEFAULT_OPENAI_MODEL = 'gpt-4.1-mini';
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';

type OpenAIChatCompletionResponse = {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
      refusal?: string | null;
    };
  }>;
};

function mapOpenAIHttpError(status: number, retryAfterHeader: string | null): ParseApiError {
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

export function createOpenAIProvider(
  config: OpenAIProviderConfig,
  fetchImpl: typeof fetch = fetch,
): ReceiptParserProvider {
  const baseUrl = (config.baseUrl ?? DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/chat/completions`;

  return {
    name: 'openai',

    async parse(input: ProviderParseInput, signal: AbortSignal): Promise<ProviderParseOutput> {
      const payload = {
        model: config.model,
        temperature: 0,
        // Privacy guarantee: prevent OpenAI from storing completions/receipt data in logs.
        store: false,
        messages: [
          {
            role: 'system',
            content: RECEIPT_SYSTEM_PROMPT,
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: RECEIPT_USER_PROMPT },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${input.image.mimeType};base64,${input.image.base64}`,
                  detail: 'high',
                },
              },
            ],
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'receipt_extraction',
            strict: true,
            schema: OPENAI_RECEIPT_JSON_SCHEMA,
          },
        },
      };

      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify(payload),
          signal,
        });
      } catch {
        if (signal.aborted) {
          throw new ParseApiError('PARSE_TIMEOUT');
        }
        throw new ParseApiError('SCANNING_UNAVAILABLE');
      }

      if (!response.ok) {
        throw mapOpenAIHttpError(response.status, response.headers.get('Retry-After'));
      }

      let data: OpenAIChatCompletionResponse;
      try {
        data = (await response.json()) as OpenAIChatCompletionResponse;
      } catch {
        throw new ParseApiError('PARSE_FAILED');
      }

      const choice = data.choices?.[0];
      if (!choice?.message) {
        throw new ParseApiError('PARSE_FAILED');
      }

      if (choice.message.refusal || choice.finish_reason === 'content_filter') {
        throw new ParseApiError('UNREADABLE_RECEIPT');
      }

      if (typeof choice.message.content !== 'string' || choice.message.content.trim() === '') {
        throw new ParseApiError('PARSE_FAILED');
      }

      const { isReceipt, receipt } = parseModelJsonText(choice.message.content);
      return { provider: 'openai', isReceipt, receipt };
    },
  };
}
