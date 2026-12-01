# Functional Design (light) — U1: SDK upgrade + data model

**Adaptive depth note:** U1 introduces no new business logic — it is dependency setup + a data-model extension already specified in `aidlc-docs/inception/application-design/component-methods.md`. No clarifying questions (no ambiguities). Full functional design folded to this note.

## Domain model change — `AttachmentFile` (extend in place; Q3=B)
File: `projects/cometchat-uikit/src/lib/components/cometchat-message-composer/cometchat-message-composer.types.ts`

Add to the existing interface (do not break existing fields):
- `fileId?: string` — SDK-assigned id (tile key once known)
- `mimeType?: string`
- `loaded?: number` / `total?: number` — bytes
- `attachment?: CometChat.Attachment` — set on `onFileUploaded`; the object we send
- Status union gains `'failed'` (retryable), `'rejected'` (not retryable), `'cancelled'`. Keep legacy `'pending' | 'uploading' | 'uploaded' | 'error'`; treat `'error'` as a deprecated alias of `'failed'`.

## Business rules (carried, not new)
- Tile identity becomes `fileId` once the SDK assigns it (until then the local `id`).
- `'uploaded'` is the success terminal; `getSuccessfulAttachments()` selects `status === 'uploaded'`.
- No persistence; no transformation beyond mapping SDK events to fields (logic lives in U2 service).

## Integration point (verification target)
The SDK beta `@cometchat/chat-sdk-javascript@4.1.12-beta` must expose: `CometChat.uploadFiles`, `MediaUploadListener` (`onProgress/onFileUploaded/onFileError/onFileFailure/onComplete`), `cancelFileUpload`, `retryFileUpload`, `clearUploadGroup`, `MediaMessage.setAttachments`/`setCaption`, and a max-file-count getter. **U1 verifies these before U2 binds to them** (requirements C-2). Divergence → design revisit, not forward progress.

## Error handling
- If the install fails (registry/auth) or the surface is absent/divergent: STOP, report, do not extend types against a false contract.
