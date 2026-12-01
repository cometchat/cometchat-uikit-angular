# Requirements — Multiple Attachments in a Single Message (Angular UI Kit)

> ⚠️ **PARTIALLY SUPERSEDED (2026-07-01) by [requirements-change-01-per-type-bubbles.md](requirements-change-01-per-type-bubbles.md).**
> The receive side is now **per-type bubbles** (`ImagesBubble`/`VideosBubble`/`AudiosBubble`/`VoiceNoteBubble`/`FilesBubble`), **not** a single `GalleryBubble`. The send model changes to **one message per attachment type**, grouped by a **`batchId`** in metadata (caption on the last message). A `enableMultipleAttachments` input (default true) gates new vs deprecated bubbles. **FR-7 below is revised** by the change doc. The composer tray (U1–U6) is largely reused; the **send path is reworked**.

**Feature**: Multiple Attachments in a Single Message
**This run's scope**: Composer Attachment Tray (`CometChatAttachmentTray` + `CometChatAttachmentTile`) — Q4 = A
**Linear parent**: ENG-36752
**Design doc**: UIKit Design Document — Multiple Attachments in a Single Message
**Date**: 2026-06-30

---

## 1. Intent Analysis
- **Request type**: New Feature (user-facing).
- **Clarity**: Clear — backed by a design doc, two screenshots, a Figma CSS spec, a reference HTML/CSS, and team discussion points; clarifying answers received.
- **Scope estimate**: Multiple components overall; **this run is single-subsystem** (the message composer) by user choice.
- **Complexity**: Complex (async upload lifecycle, per-file state machine, send gating, SDK integration), handled at Standard→Comprehensive depth.

## 2. Goal
Let a user stage **1–N files** in the composer (picker, clipboard paste, drag-and-drop), see per-file upload state, and send **one `MediaMessage`** containing all successfully-uploaded attachments plus an optional shared caption — using the real SDK upload surface in `@cometchat/chat-sdk-javascript@4.1.12-beta`. Existing single-file send keeps working (N=1 is a one-tile tray).

## 3. In Scope (this run)
The composer-side staging tray and its behavior. Two new components plus wiring into `CometChatMessageComposerComponent`.

## 4. Out of Scope (deferred to later runs)
- `CometChatGalleryBubble` (multi-attachment **receive** rendering) — Angular already grids received images via `getAttachments()`.
- Multi-attachment **previews/summarization**: reply/quote, conversation last-message, search results, thread parent/reply, edit preview.
- Media **viewer** extension to image+video pager + "download all" (beyond opening fullscreen from a tray tile).
- Final **audio tile** visual design (Pradeep) — interim basic tile only this run.
- Broad theming/localization polish beyond what the tray needs.
- Any **SDK / backend** work (owned by ENG-36751 / presigned-upload tickets).

## 5. Functional Requirements

- **FR-1 Staging & accumulation**: Open the picker in multi-select; accumulate files across repeated picks, clipboard paste (all-platform handler), and drag-and-drop (web, via existing `enableDragDrop`). Each subsequent add calls `uploadFiles(..., { muid })` with the existing group `muid`; tiles **append**, never replace. One tile per SDK-assigned `fileId`.
- **FR-2 Upload wiring**: On stage, call `CometChat.uploadFiles(files, listener, options?)`; subscribe a `MediaUploadListener` and map events to tile state: `onProgress`→percent/bytes, `onFileUploaded`→`done`+attachment, `onFileError`→`rejected` (not retryable), `onFileFailure`→`failed` (retryable), `onComplete`→recompute send-gate. Handler must treat `onComplete` as idempotent (may re-fire on each drain).
- **FR-3 Per-tile actions**: `✕` cancel while `uploading` → `cancelFileUpload(muid, fileId)`; **Remove** an uploaded/`rejected` tile → `cancelFileUpload` (safe no-op if done) + drop from set; **Retry** a `failed` tile → `retryFileUpload(muid, fileId)`. Tile statuses: `uploading | done | failed | rejected | cancelled`.
- **FR-4 Tile layout & affordances** (per screenshots + discussion point 5): image = square tile; video = square tile with centered play button; file = long horizontal card (thumb/type icon + name + type); audio = **basic** tile (icon + name + duration) [Q8=A]. Progress ring / error-exclamation / failure-retry rendered **centered** on image & video tiles and **in place of the file icon** on file tiles. Cross (`✕`) at **top-right, on hover**.
- **FR-5 Aggregate progress bar** [Q9=A]: byte-weighted `Σloaded / Σtotal` recomputed on each `onProgress`. Must **not** average percentages.
- **FR-6 Send gating** (discussion point 2): the Send button enables **only when ALL tiles are in success (`done`) status** (no tile `uploading`; ≥1 `done`). `canSend` is single-sourced: enabled in `onComplete`, disabled on every new stage/add.
- **FR-7 Send (REVISED by change-01)**: partition staged attachments **by type** and send **one `MediaMessage` per type-group** (order Images→Videos→Audios→Files), each with `metadata.batchId` (a UIKit-generated batch id); **caption on the last** message only; voice notes remain separate; `clearUploadGroup(muid)` + clear tray on success. `enableMultipleAttachments=false` → deprecated single-attachment behavior. (Original "one mixed MediaMessage" model is superseded.)
- **FR-8 Compact composer mic-hide** (discussion point, Aditya): when the tray has ≥1 attachment, **hide the mic** and let Send take its place; when the tray clears (after send or removing all tiles), the mic returns automatically. Implementation extends the existing `showVoiceButton` computed to also consider `hasAttachments()`. **Voice notes remain a standalone message** (unchanged).
- **FR-9 Validation** [Q6 → real SDK + DD]: file **count** comes from settings via a new SDK getter — checked **in the UI Kit** (reject before reaching the SDK) **and** in the SDK on `sendMediaMessage`; file **size** comes from settings — checked in the SDK `uploadFiles` and surfaced via `onFileError` (tile → `rejected`). UI Kit shows the existing localized count/size error messaging.
- **FR-10 Open fullscreen from tray** (discussion point 4): clicking a successful image/video/audio tile opens it in the existing fullscreen viewer.
- **FR-11 Shared caption**: a single caption per message (the composer text). No per-file captions.
- **FR-12 Lifecycle cleanup**: closing the composer or switching conversation calls `clearUploadGroup(muid)`; staged state is not persisted/restored.
- **FR-13 Localization**: all new tray strings (progress, errors, counts, actions) use `CometChatLocalize`; reuse existing keys where present before adding new ones.
- **FR-14 Theming**: tray + tile styling via new `--cometchat-attachment-tray-*` / `--cometchat-attachment-tile-*` tokens following BEM and the existing token-with-fallback pattern; honor the provided Figma spec/values.

## 6. Non-Functional Requirements

- **NFR-1 Security (extension ENABLED)**: sanitize/escape user-controlled strings (file names, caption) to prevent XSS in tiles/preview; validate MIME/type and size before/at upload; manage object-URL lifecycle (create for local preview, **revoke** on tile removal/send to prevent leaks); no sensitive data in logs.
- **NFR-2 Property-Based Testing (extension ENABLED)**: provide `*.property.spec.ts` for the tray state model — invariants for aggregate byte-weighted computation, `canSend` derivation, status-transition legality, accumulate/remove/cancel ordering — consistent with existing property specs.
- **NFR-3 Performance**: signals + `OnPush`; rely on the SDK's built-in `onProgress` throttling (≥1% change); `trackBy`/keyed tiles by `fileId`; never average percentages; revoke object URLs promptly.
- **NFR-4 Accessibility**: keyboard-operable cancel/remove/retry and tile activation; ARIA labels for tiles, progress, and actions; visible focus; passes `pa11y` checks.
- **NFR-5 Internationalization**: no hard-coded user-facing strings.
- **NFR-6 Compatibility / API stability** [Q7=C]: no new public `@Input`s; reuse `maxAttachments`, `allowedFileTypes`, `maxFileSize`, `showAttachmentPreview`, `enableDragDrop`. Backward compatible — existing consumers unaffected.
- **NFR-7 Code standards**: follow `.kiro/steering/coding-standards.md` and the Angular best-practices skills (standalone, signals, BEM, naming, no template function calls, trackBy).

## 7. Constraints, Dependencies & Assumptions
- **C-1 SDK**: requires `@cometchat/chat-sdk-javascript@4.1.12-beta` (install from `https://npm.cloudsmith.io/cometchat/call-team/`). Provides `uploadFiles`, `MediaUploadListener`, `cancelFileUpload`, `retryFileUpload`, `clearUploadGroup`, `muid` grouping, `MediaMessage.setAttachments/setCaption`, and the max-file-count getter (per ENG-36751 / design doc).
- **C-2 Verification gate**: the **first Construction step** is to install `4.1.12-beta` and verify the exact exported surface/signatures; if any differ from the design doc, pause and revisit design.
- **A-1 Assumption**: the caption is the existing composer text input (no separate caption field this run).
- **A-2 Assumption**: existing `AttachmentFile` model is extended/replaced by a tray state model carrying `fileId`, `mimeType`, byte `loaded/total`, `status` (incl. `rejected` vs `failed`), `attachment`, `muid`.
- **D-1 Governance**: implementation sub-issues hang under ENG-36752; commits reference the Linear sub-issue ID; status transitions per linear-integration rules.

## 8. Acceptance Criteria (this run)
1. Staging 1–N files via picker/paste/drag-drop renders one correctly-typed tile per file, accumulating across adds.
2. Each tile shows live progress and the correct terminal affordance (Retry for `failed`, Remove for `rejected`, `✕` cancel while uploading); actions call the correct SDK methods.
3. The byte-weighted aggregate bar reflects `Σloaded/Σtotal`.
4. Send is disabled until **all** tiles are `done`, then sends **one** `MediaMessage` with all attachments + caption, reusing `muid`, and clears the tray via `clearUploadGroup`.
5. Mic is hidden whenever the tray is non-empty and returns when it clears; voice notes still send as standalone messages.
6. Count/size validation behaves per FR-9; rejected files surface localized errors.
7. Clicking a successful image/video/audio tile opens the fullscreen viewer.
8. Existing single-file send still works.
9. Unit + property-based tests pass; no a11y regressions; no new public API surface beyond reused inputs.

## 9. Traceability
- DD §5 (attachment tray), §5.0–5.5 (tray/tile components, state, wiring, aggregate, layout), §6 (picking/accumulating) → FR-1..FR-7, FR-10..FR-14.
- Discussion points (Aditya: mic-hide; Prajwal: send gating, validation split; points 3–6) → FR-6, FR-8, FR-9, FR-10.
- RE findings (SDK gap, `showVoiceButton`, `AttachmentFile`, theming/l10n) → C-1, A-2, FR-8, FR-13, FR-14.
