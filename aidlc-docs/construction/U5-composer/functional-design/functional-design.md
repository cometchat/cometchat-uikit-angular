# Functional Design — U5: Composer integration

Wire the tray + service into `CometChatMessageComposerComponent`: mic-hide, send-gating, one-message send, staging routing, lifecycle. This edits the existing (large) composer — kept minimal and additive.

## Findings that shape the design
- The composer has **no inline attachment preview** today: files stage into `attachments = signal<AttachmentFile[]>` and (current flow) send as **N separate `MediaMessage`s** via `handleSendNewMessage`. The attach button opens a menu (`attachmentMenuOptions`) → file input → `processFiles`. Paste/drop also funnel into `processFiles`.
- So the tray is **additive UI** — no old preview to remove.
- `MediaMessage(receiverId, file | Array<object>, type, receiverType)` + `setAttachments/setCaption/setMuid` support a single multi-attachment message.
- Two structurally-identical `AttachmentFile` interfaces exist (`component.ts` and `types.ts`). The service/tray use `types.ts` (extended in U1). Unifying them is deferred (U6/cleanup); not required for U5 since fields overlap.

## INTEGRATION DECISION (please confirm — Q1)
**Q1 — File staging + send path**
A) **Replace** (Recommended): route the composer's file staging (menu picker / paste / drag-drop → `processFiles`) into `MediaUploadTrayService.stage()`, render the **tray** as the preview, and send **one** `MediaMessage` when the tray is non-empty. The legacy `attachments`-signal staging + per-file send loop is left in place but unused for files (no removal → low risk).
B) **Coexist** — keep the legacy flow populated too (risk: double handling).
C) Behind a flag / opt-in input.

`[Answer]:` (defaults to A if you just approve)

## Edits (assuming A)
1. **Decorator**: add `MediaUploadTrayService` to `providers` (composer-scoped instance); add `CometChatAttachmentTrayComponent` to `imports`.
2. **Inject**: `private mediaUploadTray = inject(MediaUploadTrayService)`.
3. **Computeds** (line ~184):
   - `showVoiceButton = computed(() => !composerText().trim().length && !isRecording() && !mediaUploadTray.hasTiles())` — mic hides when tray non-empty; returns when it clears (FR-8).
   - `canSend = computed(() => mediaUploadTray.hasTiles() ? mediaUploadTray.canSend() : (composerText().trim().length > 0 || isRecording()))` — Send gated on all-uploaded when staging (FR-6).
4. **Staging**: composer `processFiles(files)` → `this.mediaUploadTray.stage(files)` (menu/paste/drop all funnel here). (FR-1)
5. **Template**: mount `<cometchat-attachment-tray (addFilesClick)="handleAttachmentButtonClick()">` above the input row (both layout branches). Self-hides when empty. The tray's add button re-opens the attachment menu.
6. **Send** (FR-7): `handleSend()` — if `mediaUploadTray.hasTiles()`, call new `sendStagedMessage()`:
   - resolve receiver (user/group); `attachments = getSuccessfulAttachments()`; build one `MediaMessage(receiverId, attachments, type, receiverType)` (type = single attachment type, else `'file'`); `setAttachments(attachments)`, `setCaption(composerText())`, `setMuid(getMuid())`; set parent/quoted for thread/reply; `sendMediaMessage`; on success: play sound, announce, clear composer text + `mediaUploadTray.clearAll()`; on error: emit `error`, keep tiles.
   - else → existing text/edit path unchanged.
7. **Lifecycle**: on receiver change (`ngOnChanges` user/group) and `ngOnDestroy` → `mediaUploadTray.reset()` (FR-12).

## Untouched (explicitly)
Voice recording (standalone audio message — FR-8), mentions, rich text, reply/edit text send, emoji/stickers — all unchanged. Tray affects **file attachments only**.

## NFR
- Security: caption is `composerText()` (plain text). No innerHTML.
- A11y: mic/send swap keeps a labelled control; tray owns its own a11y.
- No new public `@Input`/`@Output` (Q7=C).

## Tests
- Update composer spec(s): mic hidden when `mediaUploadTray.hasTiles()`; `canSend` follows the tray when staging; `processFiles` routes to `stage`; `handleSend` builds one MediaMessage + `clearAll` when tiles present; single-file (N=1) still sends; voice path unaffected.
