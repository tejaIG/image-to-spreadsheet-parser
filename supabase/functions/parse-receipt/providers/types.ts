// Shared contract for AI receipt parser provider modules (Gemini & OpenAI).
// Keeping both providers behind this interface makes migrating from Gemini to
// OpenAI a single environment variable change (AI_PROVIDER=openai).

import type { ExtractedImage } from '../image.ts';
import type { ReceiptFields } from '../validation.ts';

export type ProviderName = 'gemini' | 'openai';

export type ProviderParseInput = {
  image: ExtractedImage;
  requestId: string;
};

export type ProviderParseOutput = {
  provider: ProviderName;
  isReceipt: boolean;
  receipt: ReceiptFields;
};

export interface ReceiptParserProvider {
  readonly name: ProviderName;
  parse(input: ProviderParseInput, signal: AbortSignal): Promise<ProviderParseOutput>;
}
