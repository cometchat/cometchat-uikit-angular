# Functional Design (light) — U6: validation + localization + theming + docs/demo

Final unit — polish + the recording-rule "completeness" items. Mostly mechanical/bulk. Contains a few decisions (below).

## Scope breakdown
1. **Localization** — 4 new keys currently exist only in en-US (`message_composer_attachment_limit_reached`, `message_composer_upload_failed`, `message_composer_attachment_cancel`, `message_composer_retry_upload`). Runtime already falls back to en-US, so they *work* today; the coding standard says add to all 19 locale files.
2. **Validation polish (FR-9)** — count is enforced (SDK `getMaxAttachmentCount` + UIKit in `stage()`); size is SDK-side via `onFileError`. Optional: also honor the composer's existing `allowedFileTypes` / `maxFileSize` inputs client-side in `stage()` (belt-and-suspenders, faster feedback).
3. **Theming** — tile/tray use component-scoped CSS vars with literal fallbacks (functional now). Optional: promote the `--cometchat-attachment-*` tokens into `styles/css-variables.css` (light + dark) so they're globally themeable.
4. **Docs/demo** — update the `cometchat-message-composer` MDX + a changelog entry; the sample app already renders `cometchat-message-composer`, so multi-attachment is available there with **no code change** (verify only).

## DECISIONS (please answer — governance-sensitive)

### Q1 — Localization of the 4 keys across the 18 non-English files
A) Add **proper translations** for all 18 languages (I'll translate; please have a native reviewer sanity-check) — Recommended
B) Add the **English string as a placeholder** in all 18 (keys present, translate later)
C) **Rely on the runtime en-US fallback**; don't touch other files (deviation from "add to all", but functional)

`[Answer]:` A

### Q2 — Theming tokens in `css-variables.css` (governance: confirm before adding global CSS vars)
A) **Add** `--cometchat-attachment-tile-*` / `--cometchat-attachment-tray-*` tokens (light + dark) so they're globally themeable — Recommended
B) **Keep** the component-scoped fallbacks as-is (already works; formalize later)

`[Answer]:` A

### Q3 — Client-side `allowedFileTypes` / `maxFileSize` pre-check in `stage()`
A) **Add** it (reject disallowed types / oversized files in the UIKit before upload, using existing inputs) — Recommended
B) **Leave** size to the SDK (`onFileError`) and skip `allowedFileTypes` for now

`[Answer]:` A

### Q4 — Docs/demo scope
A) Update composer **MDX** + **changelog** + verify sample app (no sample code change needed) — Recommended
B) **Changelog only** (skip MDX)

`[Answer]:` A

## NFR / tests
- Any new `stage()` validation gets unit + property coverage.
- l10n: a test asserting the 4 keys resolve (non-empty) in en-US (+ spot-check a couple locales if translated).
- No public API change.
