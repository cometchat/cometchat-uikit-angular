# Changelog Note (draft) — U1

## Dependencies
- Upgraded `@cometchat/chat-sdk-javascript` → `4.1.12-beta` (multi-attachment upload surface: `uploadFiles`, `MediaUploadListener`, `cancelFileUpload`, `retryFileUpload`, `clearUploadGroup`, `MediaMessage.setAttachments`/`setCaption`, `getMaxAttachmentCount`).

## Internal
- Extended the composer `AttachmentFile` model with `fileId`, `mimeType`, `loaded`, `total`, `attachment`, and the `failed` / `rejected` / `cancelled` upload statuses (legacy `error` retained as a deprecated alias). Backward compatible — all new fields optional.

> Not user-facing yet; feeds the Composer Attachment Tray (U2–U6).
