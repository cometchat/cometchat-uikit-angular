# U4 Code Generation Plan — CometChatAttachmentTray

**Unit**: U4 · **Depends on**: U2 (service), U3 (tile) · **Blocks**: U5
**Branch**: `feature/ENG-36752-multiple-attachment-single-message` · **Commit**: `feat(ENG-36752): …`
**Maps**: FR-1, FR-3, FR-5, FR-10; NFR-4
**Visible?** Yes — Storybook (with a stubbed service). In the real composer after U5.

## Steps

### Step 1 — Pre-flight
- [x] ENG-36752 already In Progress; audit "Starting U4".

### Step 2 — Component
- [x] `components/cometchat-attachment-tray/cometchat-attachment-tray.component.ts` — standalone, OnPush; inject `MediaUploadTrayService`; `@Output() addFilesClick`, `error`; `viewer` signal + `openViewer(tile)`/`closeViewer()`; imports tile + fullscreen-viewer + CommonModule + TranslatePipe.
- [x] `.component.html` — `@if (tray.hasTiles())` wrapper; `@for` tiles with action wiring; add button; aggregate bar (byte-weighted, `role="progressbar"`); notice; `<cometchat-fullscreen-viewer>`.
- [x] `.component.css` — BEM; horizontal scroll row; aggregate bar; component-scoped vars w/ fallbacks; focus ring.
- [x] `index.ts` (local; NOT in public-api).

### Step 3 — Localization
- [x] Reuse `message_composer_add_attachment` (exists). Add only new aria keys if needed (en-US).

### Step 4 — Tests
- [x] `*.spec.ts` (stubbed service via class token): hidden when empty; one tile per service tile; tile outputs → `tray.cancel/remove/retry`; aggregate width; add emits; viewer open/close.

### Step 5 — Storybook
- [x] `*.stories.ts` — provide a stub `MediaUploadTrayService` with preset signals; stories: Uploading (mixed), AllUploaded, WithRejected, Empty(hidden).

### Step 6 — Verify
- [x] `tsc --noEmit` clean; `vitest run …/cometchat-attachment-tray` green.

### Step 7 — Record
- [x] `feat(ENG-36752): U4 add CometChatAttachmentTray`; comment on ENG-36752; audit; mark U4 done.

## Files (≤10)
component ts/html/css/index/spec/stories (6) + aidlc-docs notes.

## Out of scope
Composer mount/mic-hide/send (U5); fullscreen pager + "download all" (deferred viewer extension); full theming tokens + bulk l10n + audio final design (U6).
