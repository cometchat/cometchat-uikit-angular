# System Architecture (Scoped — Message Composer Subsystem)

> Scope: this reverse-engineering pass is intentionally limited to the parts of the CometChat Angular UI Kit that the "Multiple Attachments in a Single Message" feature touches — the message composer (staging/upload/send), media message bubbles (receive-side rendering), the CometChat JS SDK media surface, theming tokens, and localization. Full-system RE was skipped as low value for this change.

## System Overview
- **Product**: `@cometchat/chat-uikit-angular` — an Angular component library that renders chat UI on top of the CometChat JavaScript Chat SDK.
- **Workspace**: Angular CLI multi-project workspace.
  - `projects/cometchat-uikit` — the publishable library (all feature code).
  - `projects/sample-app` — a demo app consuming the library.
- **Rendering model**: standalone components, `ChangeDetectionStrategy.OnPush`, Angular **signals** for local state, RxJS for async streams (debounced search, subscriptions).

## Component Descriptions (in-scope)

### CometChatMessageComposerComponent
- **Purpose**: text + media input surface; builds and sends messages.
- **Responsibilities**: text entry (rich text), attachment selection (picker/drag-drop), per-file local preview, voice recording, mentions, reply/edit modes, send.
- **Dependencies**: `MessageComposerService` (send/upload), `RichTextEditorService`, `ChatStateService`, `CometChatLocalize`, CometChat JS SDK.
- **Type**: Application (UI component). Decomposed into ~25 helper modules (`*-utils.ts`, `*-handler.ts`) co-located in the component folder.

### Media message bubbles (receive-side)
- `CometChatMessageBubbleComponent` — resolves a message to a content bubble via hard-coded `getBubbleType()` + `BUBBLE_TYPE_MAP` / `CONTENT_TYPE_MAP` and `@if (contentType === ...)` template branches (no DataSource registry).
- Per-type bubbles: `CometChatImageBubbleComponent`, `CometChatVideoBubbleComponent`, `CometChatAudioBubbleComponent`, `CometChatFileBubbleComponent`, `CometChatStickerBubbleComponent`.
- **Note**: `CometChatImageBubbleComponent` already supports multiple attachments (`extractMediaAttachments()`, single/grid/overflow-count layouts, fullscreen gallery) — a useful precedent for the new GalleryBubble.

### Services / cross-cutting
- `MessageComposerService` — message construction, send, upload-progress tracking signals.
- `CometChatLocalize` (+ `translate` pipe) — i18n.
- Theming via global CSS custom properties (`projects/cometchat-uikit/src/lib/styles/css-variables.css`) + per-component BEM SCSS/CSS.

## Integration Points
- **External SDK**: `@cometchat/chat-sdk-javascript` `^4.1.11`. The UI Kit constructs `CometChat.MediaMessage` and calls `CometChat.sendMediaMessage(...)`; reads received attachments via `message.getAttachments()`.
- **No backend/infra in this repo** — it is a client library; transport/upload is owned by the SDK + CometChat backend.

## Architectural Constraint Relevant to This Feature
- The current send path creates **one `MediaMessage` per file** and sends each as a **separate message**. "One message with N attachments" is **not** supported by the installed SDK (`4.1.11`).
- The design doc assumes a new SDK surface (`CometChat.uploadFiles`, `MediaUploadListener`, `cancelFileUpload`/`retryFileUpload`/`clearUploadGroup`, `muid` grouping, `MediaMessage.setAttachments`). **None of these exist in the codebase today** — confirmed by search. This is a hard cross-team dependency (JS SDK: ENG-36751) and the primary architectural risk for the Angular work.
