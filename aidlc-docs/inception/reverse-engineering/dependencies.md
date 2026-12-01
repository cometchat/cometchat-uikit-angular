# Dependencies

## External Dependencies (key)
### @cometchat/chat-sdk-javascript
- **Version**: `^4.1.11` (installed)
- **Usage**: `MediaMessage` construction, `sendMediaMessage`, received `getAttachments()`, message type/receiver constants.
- **Purpose**: chat data models + upload/transport.
- **GAP (critical)**: does not expose the multi-attachment upload surface the feature requires (`uploadFiles`, `MediaUploadListener`, `cancelFileUpload`/`retryFileUpload`/`clearUploadGroup`, `muid` grouping, `MediaMessage.setAttachments`, max-file-count getter). Verified absent via code search.

### @angular/core
- **Version**: `^21.0.0`
- **Usage**: framework (signals, standalone, DI).

## Cross-team / Cross-repo Dependencies (blocking)
- **JS Chat SDK — ENG-36751** (`[JS SDK] Multiple attachments in a single MediaMessage — presigned upload manager, per-file progress, cancel/retry`). The Angular composer tray cannot fully function until this SDK surface ships. Mitigation: develop against a typed adapter/interface mirroring the design-doc SDK contract; integrate when the SDK build is available.
- **Backend**: S3 presigned URL upload (ENG-29761 / related) — owned upstream; out of scope for Angular.

## Internal Dependencies
- `CometChatMessageComposerComponent` → `MessageComposerService` (send/upload), `CometChatLocalize`, theme tokens.
- `CometChatMessageBubbleComponent` → per-type bubble components (direct imports).
- New `CometChatAttachmentTray`/`Tile` → composer host, SDK upload adapter, theme tokens, localization.
- New `CometChatGalleryBubble` → message-bubble host (map + template branch).

## Governance / Release Dependency
- Linear parent: **ENG-36752** (Release Angular UI Kit v5.0.4) — implementation sub-issues to hang here per user decision.
