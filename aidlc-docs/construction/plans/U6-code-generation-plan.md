# U6 Code Generation Plan — validation + localization + theming + docs/demo

**Unit**: U6 (final) · **Depends on**: U5 · **Blocks**: — (feature complete after this)
**Branch**: `feature/ENG-36752-multiple-attachment-single-message` · **Commit**: `feat(ENG-36752): …`
**Maps**: FR-9, FR-13, FR-14; NFR-1, NFR-5
**Assumes recommended answers (Q1=A, Q2=A, Q3=A, Q4=A).** Adjust per your answers.

## Steps

### Step 1 — Pre-flight
- [x] ENG-36752 In Progress; audit "Starting U6".

### Step 2 — Localization (Q1)
- [x] Add the 4 keys to the 18 non-en-US `resources/*/translation.json` (translated [A] / English placeholder [B] / skip [C]). Validate every JSON parses.

### Step 3 — Validation polish (Q3)
- [x] If A: in `MediaUploadTrayService.stage()`, honor composer-provided `allowedFileTypes` / `maxFileSize` (reject before upload with a localized notice). Wire the inputs from the composer into the service (setter or params). Add unit + property tests.

### Step 4 — Theming tokens (Q2)
- [x] If A: add `--cometchat-attachment-tile-*` / `--cometchat-attachment-tray-*` tokens to `styles/css-variables.css` (light + dark blocks) with the current fallback values; keep the component fallbacks as a safety net.

### Step 5 — Docs / changelog / demo (Q4)
- [x] Update `docs/components/cometchat-message-composer.mdx` (multi-attachment section) [A].
- [x] Add a changelog entry (from `aidlc-docs/construction/U1-sdk-model/code/changelog-note.md` + feature summary).
- [x] Verify the sample app renders `cometchat-message-composer` (feature auto-available); note if a demo tweak helps.

### Step 6 — Verify
- [x] `tsc --noEmit` clean; `vitest run` for touched areas green; `node -e JSON.parse` on all edited locale files.

### Step 7 — Feature completion recording (recording rule Step 16)
- [x] `feat(ENG-36752): U6 …`; comment on ENG-36752 with the unit + **feature** completion summary (all units, files, deviations, sample-app note).
- [x] Update `aidlc-state.md`: Construction complete → Build & Test.

## Files
Up to ~18 locale JSONs + `media-upload-tray.service.ts` (+ specs) + `css-variables.css` + `docs/.../*.mdx` + aidlc-docs. (Locale bulk = org scaffolding exception.)

## After U6
Only **Build & Test** (AI-DLC final stage) remains — full build + test run + a manual smoke checklist for you.
