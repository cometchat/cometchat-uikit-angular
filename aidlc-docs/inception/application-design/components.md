# Components — Composer Attachment Tray

> ⚠️ **UPDATED 2026-07-01 by [../requirements/requirements-change-01-per-type-bubbles.md](../requirements/requirements-change-01-per-type-bubbles.md).** The receive-side `GalleryBubble` is **replaced** by five per-type bubbles (`ImagesBubble`, `VideosBubble`, `AudiosBubble`, `VoiceNoteBubble`, `FilesBubble`) grouped by `batchId`. The composer **send path** is reworked to emit one message per attachment type. Composer tray/tile/service below remain valid (with an audio-tile visual update pending).

> Decisions applied: dedicated service owns state (Q1=A); components kept **internal** / not exported from `public-api.ts` (Q2=B); `AttachmentFile` **extended in place** (Q3=B); **bespoke** tile markup (Q4=A); reuse existing `cometchat-fullscreen-viewer` (Q5=A); composer **text = caption** (Q6=A).

## C1. `CometChatAttachmentTile` (NEW, internal)
- **Selector**: `cometchat-attachment-tile`
- **Folder**: `src/lib/components/cometchat-attachment-tile/` (local `index.ts`; **not** added to top-level `components/index.ts` or `public-api.ts`).
- **Type**: presentational ("dumb"), `OnPush`, standalone.
- **Responsibility**: render one staged item by `tile.type` — image (square), video (square + play overlay), file (horizontal card: type icon + name + type), audio (basic card: icon + name + duration). Overlay the right state affordance (progress ring while `uploading`; error-exclamation + **Retry** when `failed`; error + **Remove** when `rejected`), centered on image/video tiles and in place of the file icon on file tiles. `✕` cancel at top-right on hover.
- **Inputs**: `tile: AttachmentFile` (extended); `alignment?` (n/a, composer only).
- **Outputs** (no `on` prefix): `cancelClick`, `removeClick`, `retryClick`, `tileClick` (open fullscreen for successful media).

## C2. `CometChatAttachmentTray` (NEW, internal)
- **Selector**: `cometchat-attachment-tray`
- **Folder**: `src/lib/components/cometchat-attachment-tray/` (local `index.ts`; not exported).
- **Type**: container, `OnPush`, standalone. Injects `MediaUploadTrayService`.
- **Responsibility**: render the horizontally-scrolling strip of `CometChatAttachmentTile`s + the byte-weighted **aggregate bar** + an "add" affordance. Visible only when ≥1 tile is staged. Maps tile outputs to service actions (`cancel`/`remove`/`retry`) and opens the fullscreen viewer on `tileClick`.
- **Inputs**: none required (reads `MediaUploadTrayService` signals). Optional internal flags only — **no new public `@Input`s** (Q7=C).
- **Outputs**: `addFilesClick` (delegates to composer's existing picker); `error`.
- **Reuses**: `CometChatFullscreenViewerComponent` for fullscreen preview.

## C3. `CometChatMessageComposerComponent` (MODIFIED)
- Mounts `<cometchat-attachment-tray>` between the input row and actions, shown when `mediaUploadTray.hasTiles()`.
- **Mic-hide**: `showVoiceButton` computed extended to `… && !mediaUploadTray.hasTiles()`; Send takes the mic's place. Voice notes unchanged (standalone).
- **Send gating**: when the tray is non-empty, `canSend` derives from `mediaUploadTray.canSend()` (all tiles `done`).
- **Send**: when tiles exist, build **one** `MediaMessage` with `setAttachments(successfulAttachments)` + `setCaption(composerText)`, reuse the tray `muid`, `sendMediaMessage`, then `clearUploadGroup`. Single-file path preserved (N=1).
- **Staging**: existing picker/paste/drag-drop entrypoints route into `mediaUploadTray.stage(files)`.
- **Lifecycle**: on conversation switch / destroy / close-preview → `mediaUploadTray.clearAll()`.
- **No new public `@Input`s/`@Output`s** added.

## Reused existing components (no new versions)
- `CometChatFullscreenViewerComponent` (`cometchat-fullscreen-viewer`) — fullscreen open from a tile.
- Existing composer helper modules (`*-utils.ts`) — picker/paste/drag entrypoints, send flow.
