// Supabase Edge Function entrypoint for POST /functions/v1/parse-receipt.
// Deploy with: supabase functions deploy parse-receipt --no-verify-jwt

import { createParseReceiptHandler } from './handler.ts';

declare const Deno: {
  env: { toObject(): Record<string, string | undefined> };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

const handler = createParseReceiptHandler({
  env: Deno.env.toObject(),
});

Deno.serve(handler);
