# ReceiptSheet

Snap. Review. Export. A small Expo app that turns a photo of one receipt into six editable fields
(merchant, date, subtotal, tax, total, currency), saved locally and exported as CSV.

The product spec (single source of truth) lives in the project files as `README.md`; this file covers
running the code.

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
| `EXPO_PUBLIC_PARSE_RECEIPT_URL` | `parse-receipt` function URL, required in `live` mode |
| `EXPO_PUBLIC_SUPABASE_URL` | Reserved for the live milestone, unused so far |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional; sent as `apikey`/`Bearer` in live mode |

`EXPO_PUBLIC_*` values are public. Never put an AI provider key in the app.
If the mode is unset, development builds use mock and production builds fail with a clear
configuration error (no silent fallback to mock).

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
- **Bundle id / package** are placeholders `com.example.receiptsheet`, to be replaced before any store build.

## Known limitations

- Not yet run on a physical device or simulator. Typecheck, lint, unit tests and an iOS + Android
  bundle export (`expo export`) pass in CI-like conditions only.
- Saving, history, edit/delete, CSV export and the "Delete all" action arrive with the history milestone;
  until then `saveDraft` rejects and the review screen shows "Couldn't save receipt".
- The live client adapter exists, but the `parse-receipt` function is not built yet.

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
