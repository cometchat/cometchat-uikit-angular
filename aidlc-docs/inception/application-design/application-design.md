# Application Design (Consolidated) — Composer Attachment Tray

## Overview
Add a composer **staging tray** that stages 1–N files, drives per-file upload via the SDK (`4.1.12-beta`), and sends **one** `MediaMessage` with all attachments + a shared caption. A dedicated composer-scoped service owns the state machine; two new internal components render the UI; the composer wires mic-hide and send gating. Receive-side rendering (GalleryBubble) and previews are out of scope this run.

## Design decisions (from application-design-plan answers)
| # | Decision |
|---|---|
| Q1 | State + SDK orchestration in a new injectable **`MediaUploadTrayService`** (composer-scoped). |
| Q2 | `CometChatAttachmentTray` / `CometChatAttachmentTile` are **internal** (not exported from `public-api.ts`). |
| Q3 | **Extend `AttachmentFile`** in place (add `fileId`, `mimeType`, `loaded`, `total`, `attachment`, new statuses). |
| Q4 | **Bespoke** tile markup per the Figma CSS spec. |
| Q5 | **Reuse** `cometchat-fullscreen-viewer` for fullscreen open. |
| Q6 | **Composer text** is the shared caption (`setCaption`). |

## Building blocks
- **`MediaUploadTrayService`** — signals (`tiles`, `aggregate`, `hasTiles`, `canSend`), `muid`, methods `stage/cancel/remove/retry/clearAll/getSuccessfulAttachments/getMuid`, `MediaUploadListener` mapping, validation, object-URL lifecycle. (See `services.md`.)
- **`CometChatAttachmentTile`** — presentational; one tile by type with progress/error/retry/remove/cancel affordances; emits actions + `tileClick`. (See `components.md`/`component-methods.md`.)
- **`CometChatAttachmentTray`** — container; injects the service; renders tiles + aggregate bar + add; opens fullscreen.
- **`CometChatMessageComposerComponent`** — provides the service; mounts the tray; `showVoiceButton` & `canSend` updated; multi-attachment send branch; lifecycle clear.

## Key data flow — happy path
1. User picks/pastes/drops files → composer → `mediaUploadTray.stage(files)`.
2. Service validates count, calls `uploadFiles(files, listener, {muid?})`, seeds tiles (`uploading`).
3. `onProgress` updates tiles + aggregate; `onFileUploaded` → `uploaded` (+ `attachment`).
4. `onComplete` → `canSend = successful.length > 0`. Composer enables Send; mic hidden while `hasTiles()`.
5. User clicks Send → composer builds **one** `MediaMessage` (`setAttachments(getSuccessfulAttachments())`, `setCaption(text)`, reuse `getMuid()`) → `sendMediaMessage` → `clearAll()` (→ `clearUploadGroup`) → tray empties → mic returns.

## Error/edge handling
- `onFileError` → tile `rejected` (Remove only); `onFileFailure` → tile `failed` (Retry). Cancel mid-flight → `cancelFileUpload` + drop tile. New files added mid-session → `setCanSend(false)` until the next `onComplete`. Conversation switch/close → `clearAll()`. N=1 produces a single-attachment message; existing single-file send remains functional.

## NFR hooks
- **Security**: object-URL revoke on remove/cancel/clear/send; untrusted name/caption via auto-escaped interpolation only.
- **PBT**: property tests over the service reducer — aggregate is byte-weighted (never averaged), `canSend` true iff no `uploading` & ≥1 `uploaded`, status transitions legal, stage/cancel/remove ordering invariants.
- **A11y**: tile actions keyboard-operable + ARIA-labelled; `LiveAnnouncerService` for upload-complete/error; focus management on add/remove.
- **Perf**: signals + OnPush; `trackBy` fileId; rely on SDK `onProgress` throttling.

## Constraints
- Hard dependency on `@cometchat/chat-sdk-javascript@4.1.12-beta`. Construction step 1 verifies the exported surface before relying on it; mismatches trigger a design revisit.

## Traceability
- `requirements.md` FR-1..FR-14, NFR-1..NFR-7 → components/service/composer changes above.
- Maps to detailed artifacts: `components.md`, `component-methods.md`, `services.md`, `component-dependency.md`.
