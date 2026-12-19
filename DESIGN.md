# ReceiptSheet design guide

ReceiptSheet turns a paper receipt into one editable spreadsheet row. Design around three decisions. Which photo should I use? Do the fields agree with the paper? Which records will I export?

## Screen hierarchy

| Surface | First task | Layout and feedback |
| --- | --- | --- |
| Scan | Take or select a photo | Lead with the viewfinder and one filled camera action. Keep photo selection directly below. Show a short first-use instruction until the first save, then show the three most recently saved records. |
| Review | Check extraction against the source | Keep the original photo in reach. Tapping it opens a scrollable full-width image. Put merchant first, then date and currency, then the three amounts. End with Save receipt. |
| Receipts | Find, open or export a record | Keep search and export above the scrolling list. Show the match count during search. Export all always includes the full collection. |
| Edit | Correct a saved record | Use the review fields in the same order. Separate the destructive action from Save changes. The source photo only exists during review. |
| Privacy & data | Understand processing and control local records | Separate processing, device storage and deletion. Use a dismissible sheet with an explicit Done action. |

Use Expo Router for navigation. Scan and Receipts are peer native tabs. Push Review and Edit onto the stack so the platform back gesture and dirty-form guard both work. Reserve the full-screen photo viewer for temporary inspection. Closing it must preserve the draft.

## Foundation

Use `src/theme.ts` for colors, type, geometry and responsive thresholds. Follow system appearance and font scaling. The system font keeps interface text aligned with native navigation and keyboard controls.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| background | #FAFBFA | #101413 | Screen and row canvas |
| surface | #EBEFED | #212825 | Search, photo backing, pressed rows and secondary buttons |
| text | #131C19 | #F6F8F7 | Merchant, amounts and titles |
| textSecondary | #596760 | #A5B1AB | Field labels, dates, currency codes and guidance |
| border | #D8DFDB | #323B37 | Hairline rules between related values |
| accent / onAccent | #007456 / #FFFFFF | #64E6B5 / #073426 | Primary action, focus, links and selected navigation |
| muted | #87968E | #718179 | Secondary symbols and disclosure indicators |
| warning | #895409 | #F3C379 | Details that need checking |
| danger | #B92E32 | #FF928F | Validation errors and destructive actions |

Use the light and dark scanner assets in `assets/images` for the viewfinder. The paper shadow is the only custom elevation. Use the same receipt silhouette for the wordmark, app icon and splash screen. Use flat surfaces everywhere else. Native navigation and system sheets supply their own depth.

| Text style | Size / line height | Weight | Purpose |
| --- | --- | --- | --- |
| title | 30 / 36 | 700 | Library title and first scan |
| heading | 21 / 27 | 700 | Section titles, merchant and final total in a form |
| value | 17 / 23 | 500 | Field values and receipt rows |
| body | 16 / 24 | 400 | Explanations |
| action | 17 / 23 | 600 | Buttons |
| link | 15 / 21 | 600 | Text actions, labels and counts |
| detail | 14 / 20 | 400 | Dates, hints and validation |
| caption | 13 / 18 | 500 | ISO currency codes |

Use tabular digits for monetary values. Preserve decimal precision, refund signs and the recorded currency. Show currency separately in a quieter style. Keep unprinted values empty. Never combine amounts across currencies in a summary.

## Space and adaptation

- Use the 4, 8, 12, 16, 24, 32 and 48 point spacing scale. Start with 24 point phone gutters, 14 point row padding and 32 points before the primary form action.
- Use 8 point corners on small image controls, 12 on text fields and 15 on buttons, search and previews. Separate rows with a single rule. Avoid wrapping individual fields or rows in cards.
- Measure available width relative to font scale. Below 350 effective points, stack paired inputs, row amounts and library actions. Keep all content reachable by scrolling.
- Cap a single column at 640 points. At 720 effective points, allow up to 1000 points for two columns. Pair capture with recent records and the review image with its fields. Keep edit and privacy in a single reading column.
- Let native insets account for the keyboard, headers and tabs. Preserve the last row and the last action at large text sizes.

## Interaction contracts

- **Buttons** use a minimum 48 point target, an explicit accessible name, immediate pressed feedback and a visible keyboard focus outline. Disable repeated submissions during work. Label icon-only actions by their result.
- **Fields** keep the label visible when filled. Use tinted inputs for metadata and right-aligned amounts with rules between rows. Highlight the active border or underline and keep space for format hints. Focus the first invalid field after a failed save. Next follows visual order and Done ends editing. Keep the full keyboard available for date separators where a numeric keyboard lacks them.
- **Selection** uses the system photo picker. Currency accepts a three-letter code. If a future field needs a dropdown, use a native menu with a visible current choice and accessible selection state.
- **Dialogs** use native alerts for permissions, discard decisions and destructive confirmation. Name the data affected, explain the consequence and give a clear cancellation action.
- **Lists** use ReceiptRow on both tabs. Announce the full merchant, amount and date as one control. Align the amount with the merchant and the currency with the date. Stack unusually long amounts to protect the merchant column. Search matches local merchant, date, currency and total values.
- **Motion** follows native transitions and scrolling. Use progress indicators only while work is active. Avoid looping decorative animation.

## State and quality checks

Keep loading, empty results and failed reads distinct. A failed scan retains its preview and offers retry where appropriate, manual entry and another photo. Show validation messages next to their fields. An ambiguous day and month or a mismatch between subtotal, tax and total warrants a readable advisory. Let the user decide what to save.

After a successful save, show the updated list. On Android, offer saving the CSV to a selected folder as well as sharing it. Confirm the folder export after the file is written. Opening a share sheet establishes that the CSV is ready to share. Only the share destination can confirm that a shared copy was saved.

Before shipping visual changes, inspect light and dark modes, large text, a first scan, a long merchant, missing values and a multi-currency list. Exercise keyboard traversal, expanding the photo, canceling extraction, editing, canceling deletion and exporting while filtered. Check that the exported rows match the full saved collection. Run `npm run check`.
