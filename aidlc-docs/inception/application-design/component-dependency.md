# Component Dependencies & Communication

## Dependency graph (text)
```
CometChatMessageComposerComponent
  provides ─────────────▶ MediaUploadTrayService  (composer-scoped instance)
  renders ──────────────▶ CometChatAttachmentTray
                              injects ───────────▶ MediaUploadTrayService (same instance)
                              renders ──────────▶ CometChatAttachmentTile (per tile)
                              opens   ──────────▶ CometChatFullscreenViewerComponent (reused)
  MediaUploadTrayService
      wraps ────────────▶ CometChat SDK 4.1.12-beta
                            (uploadFiles / MediaUploadListener /
                             cancelFileUpload / retryFileUpload / clearUploadGroup)
      uses  ────────────▶ CometChatLocalize, LiveAnnouncerService
  CometChatMessageComposerComponent
      uses  ────────────▶ MessageComposerService (existing) for final sendMediaMessage
```

## Communication patterns
- **State down**: `MediaUploadTrayService` exposes signals (`tiles`, `aggregate`, `hasTiles`, `canSend`). Tray and composer read them reactively (OnPush). No prop-drilling of state.
- **Actions up→service**: `CometChatAttachmentTile` emits `cancelClick/removeClick/retryClick/tileClick`; `CometChatAttachmentTray` maps these to `MediaUploadTrayService` methods. The picker/paste/drop entrypoints in the composer call `mediaUploadTray.stage(files)`.
- **Composer ↔ service**: composer reads `hasTiles()`/`canSend()` for mic-hide + send gating; on send it pulls `getSuccessfulAttachments()` + `getMuid()`, builds the message, then calls `clearAll()`.
- **One instance per composer**: because the service is provided in the composer's `providers`, the main composer and a thread composer have independent trays/`muid`s — no cross-talk.

## Touch list (files to change/add)
**Add (internal):**
- `components/cometchat-attachment-tile/{component.ts,html,css,index.ts,spec.ts,property.spec.ts,stories.ts}`
- `components/cometchat-attachment-tray/{component.ts,html,css,index.ts,spec.ts,stories.ts}`
- `services/media-upload-tray.service.ts` (+ `.spec.ts`, `.property.spec.ts`)

**Modify:**
- `cometchat-message-composer.component.ts` (provide service; `showVoiceButton`, `canSend`; mount tray; staging entrypoints; send branch; lifecycle clear)
- `cometchat-message-composer.component.html` (mount `<cometchat-attachment-tray>`; mic/send swap)
- `cometchat-message-composer.types.ts` (extend `AttachmentFile`)
- `cometchat-message-composer.send-utils.ts` / `.voice-utils.ts` / `.file-utils.ts` (route through service; mic-hide already via computed)
- localization `resources/*/translation.json` (new keys, reuse where possible)
- `styles/css-variables.css` only if a needed token is missing (ask first — coding standard)

**NOT modified:** `public-api.ts` / top-level `components/index.ts` (tray/tile stay internal — Q2=B).

## Risks / sequencing
- Service + extended model must land before tray/tile (compile dependency).
- SDK surface verified first (Construction step 1) — if signatures differ from this design, revisit `services.md`.
