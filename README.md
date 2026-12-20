# ReceiptSheet

Snap. Review. Export. A small Expo app that turns a photo of one receipt into six editable fields
(merchant, date, subtotal, tax, total, currency), saved locally and exported as CSV.

See `DESIGN.md` for the interface specification. This file covers development and deployment.

## Stack

Expo SDK 58 · Expo Router · TypeScript · expo-image-picker / -image-manipulator / -file-system /
-sqlite / -sharing / -crypto · Jest (`jest-expo` preset).

## Setup

```bash
npm install
cp .env.example .env          # EXPO_PUBLIC_PARSER_MODE=mock by default
npx expo start                # scan the QR code with Expo Go (SDK 58) or a dev build
```

All native modules used are included in Expo Go, so no development build is needed for milestone 1.

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
npm test            # jest
npm run check       # all three
```

## Environment

| Variable | Meaning |
|---|---|
| `EXPO_PUBLIC_PARSER_MODE` | `mock` (default, sends nothing anywhere) or `live` |
| `EXPO_PUBLIC_PARSE_RECEIPT_URL` | `parse-receipt` Edge Function URL, required in `live` mode |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL used for anonymous authentication |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase anon/publishable key sent with anonymous auth and scan requests |

`EXPO_PUBLIC_*` values are public. Never put an AI provider key in the app.
If the mode is unset, development builds use mock and production builds fail with a clear
configuration error (no silent fallback to mock).

## API integration and anonymous authentication

The `supabase/functions/parse-receipt/` Edge Function processes receipt data in memory and supports
two AI providers behind a single interface (`providers/types.ts`).

- **Gemini API module** (`providers/gemini.ts`) — default (`AI_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`).
- **OpenAI API module** (`providers/openai.ts`) — optional provider (`AI_PROVIDER=openai`, `OPENAI_MODEL=gpt-4.1-mini`, sends `store: false`). Provider retention is governed by the applicable service terms and settings.
- **Anonymous Auth** (`src/features/auth/anonymousAuth.ts` + `supabase/functions/parse-receipt/auth.ts`) — Supabase verifies each anonymous JWT. Credentials are kept in secure device storage. A service-role-only database function reserves short-lived quota counters using pseudonymous identifiers. Receipt images and extracted fields are processed in memory. The privacy screen supports deletion of local records and the scanning identity.

### Deploying & Switching Providers

```bash
# 1. Enable Anonymous Sign-Ins in Supabase Dashboard -> Authentication -> Providers
# 2. Apply the quota and guest-retention migrations to the linked project
npx supabase@latest db push --remote --dry-run
npx supabase@latest db push --remote

# 3. Configure server-only secrets (see supabase/functions/parse-receipt/.env.example).
# Set GEMINI_PAID_DATA_PROCESSING=true only for a verified paid billing account.

# 4. Deploy the Edge Function (--no-verify-jwt lets auth.ts verify & return structured 401s)
npx supabase@latest functions deploy parse-receipt --no-verify-jwt --use-api

# 5. To change providers, configure the new provider and update the privacy disclosures.
```

## Android production release

The EAS production profile produces a signed Android App Bundle for `com.tejaig.receiptsheet`.
Configure the public Supabase endpoint and publishable key in the EAS production environment.
The pre-install check requires live mode and matching HTTPS endpoints.

```bash
npm run check
npx expo-doctor
npx eas-cli@latest build --platform android --profile production
```

## Layout

```
src/app/                     routes (Expo Router)
  _layout.tsx                stack + startup temp-file sweep
  (tabs)/index.tsx           Home / capture + recent receipts
  (tabs)/receipts.tsx        History (milestone 3)
  review.tsx                 new-receipt draft: processing, errors, editable form
  receipt/[id].tsx           edit saved receipt (milestone 3)
  privacy.tsx                privacy info / delete all (milestone 3-4)
src/features/receipts/
  image.ts, imageSize.ts     pick, orient/resize/JPEG, temp-file cleanup
  parser.ts                  mock + live client adapter, error mapping
  draft.ts                   form mapping + stale-response guard
  validation.ts, format.ts   field normalization/validation, display helpers
  privacy.ts                 first-upload notice
src/components/              Button, FieldInput, ReceiptRow
src/theme.ts                 semantic colour tokens (light/dark), spacing
tests/                       unit tests
```

## Milestone 1 decisions (spec left these open)

- **Routes under `src/app/`**: that's where the SDK 58 template puts them; the spec's layout is a suggestion.
- **Mock receipt** is a fixed synthetic sample ("Sample Coffee Co.", 10.00 + 0.80 = 10.80) with currency
  left null so the "Not found" state is visible. It ignores the photo and waits 900 ms so the
  processing/cancel UI can be exercised.
- **Privacy notice** is shown only in `live` mode, since mock mode never uploads the photo.
- **Image prep**: longest edge capped at 2048 px (never upscaled), JPEG quality 0.85, one re-encode at 0.7
  if the result exceeds 5 MiB, otherwise "image too large". Picker runs at quality 1 so we compress once.
- **Temp images** live in `cache/receipt-drafts/<draftId>.jpg`; deleted on save, discard or leaving
  review; files older than 24 h are swept at startup.
- **Cancel / failure** shows one screen with Try again, Enter details manually and Choose another photo.
  No automatic retries.
- **Money keyboard**: `numbers-and-punctuation` on iOS (so a minus sign is available for refunds), `numeric` on Android.
- **Currency** is a validated 3-letter input (no picker), per spec P0.
- **Application ID** for Android is `com.tejaig.receiptsheet`. The iOS bundle ID still needs a permanent identifier before an App Store build.

## Known limitations

- Live extraction requires an internet connection and a functioning remote provider. Users can enter receipt details manually when a scan fails.
- Saved receipt details are local to the device. CSV export is available for external storage and spreadsheet use.
- Simulator and emulator testing has covered receipt extraction, review, saving, editing and export. Physical-device testing and Play Console internal testing are required for the release rollout.

## Manual QA (milestone 1)

- [ ] Fresh install opens on the Scan tab.
- [ ] Scan receipt asks for camera permission only when tapped; denying shows an explanation and Open Settings.
- [ ] Choose photo opens the system picker; cancelling returns to Home silently.
- [ ] Portrait, landscape, HEIC and large photos show upright in the review preview.
- [ ] Processing shows "Reading your receipt…"; Cancel offers retry, manual entry or another photo.
- [ ] All six fields are editable; currency shows "Not found"; required errors show text, not only colour.
- [ ] Subtotal + tax ≠ total shows a non-blocking warning.
- [ ] Back after editing asks before discarding.
- [ ] Dark mode and large text remain readable.

## License

MIT. See [LICENSE](LICENSE).
