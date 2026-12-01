# U3 Code Generation Plan — CometChatAttachmentTile

**Unit**: U3 · **Depends on**: U1 (model) · **Blocks**: U4
**Branch**: `feature/ENG-36752-multiple-attachment-single-message` · **Commit**: `feat(ENG-36752): …`
**Maps**: FR-3, FR-4, FR-10; NFR-1, NFR-4
**Visible?** Yes — via **Storybook** (`npm run storybook`) even before composer wiring.

## Steps

### Step 1 — Pre-flight
- [x] ENG-36752 already In Progress; audit "Starting U3".
- [x] Confirm icon assets exist (play, close, error/exclamation, retry, generic file, audio). If any missing → flag, don't invent.

### Step 2 — Component
- [x] `components/cometchat-attachment-tile/cometchat-attachment-tile.component.ts` — standalone, OnPush; `@Input({required:true}) tile`; outputs `cancelClick/removeClick/retryClick/tileClick`; precompute derived view (type flags, displaySize) in the `tile` setter to avoid template function calls; exported pure helper `affordanceFor(status)`.
- [x] `.component.html` — bespoke markup per type + status overlays per functional design; mask-image icons; a11y roles/labels; `data-testid`s.
- [x] `.component.css` — BEM; CSS variables for tokenized props; **component-scoped vars with fallbacks** for non-tokenized dimensions (per approved theming decision); `:focus-visible` ring.
- [x] `index.ts` barrel (local only; NOT added to `public-api.ts` / top-level `components/index.ts`).

### Step 3 — Localization
- [x] Reuse existing keys where possible (`message_composer_remove_attachment`, `accessibility_*`). Add only aria labels that don't exist (en-US; fallback covers other langs; full translations in U6). Search before adding.

### Step 4 — Tests
- [x] `*.spec.ts` — per-type render; affordance/event per status (cancel/remove/retry/tileClick); aria + data-testid present.
- [x] `*.property.spec.ts` — `affordanceFor(status)` exhaustive over all `AttachmentTileStatus`.

### Step 5 — Storybook
- [x] `*.stories.ts` — stories: ImageUploading, ImageUploaded, VideoUploaded, FileUploading, FileRejected, AudioUploaded, Failed(retry). Lets the tile be **seen** in Storybook.

### Step 6 — Verify
- [x] `tsc --noEmit` clean; `vitest run …/cometchat-attachment-tile` green.

### Step 7 — Record
- [x] `feat(ENG-36752): U3 add CometChatAttachmentTile`; comment on ENG-36752; audit; mark U3 done.

## Files (≤10)
component ts/html/css/index/spec/property.spec/stories (7) + maybe en-US aria keys + aidlc-docs notes.

## Out of scope
Tray strip + fullscreen open (U4), composer wiring (U5), full theming tokens + audio final design + bulk l10n (U6).
