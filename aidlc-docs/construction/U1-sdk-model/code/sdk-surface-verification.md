# SDK Surface Verification — `@cometchat/chat-sdk-javascript@4.1.12-beta`

**Result: PASS.** The installed beta exposes the full multi-attachment upload surface assumed by the design doc. No divergence — U2 may bind to these signatures. Typings file: `node_modules/@cometchat/chat-sdk-javascript/CometChat.d.ts`.

## Verified signatures (verbatim)
```ts
// CometChat static methods
static uploadFiles(files: any[], listener: MediaUploadListener, options?: UploadOptions): { muid: string; fileIds: string[] };
static cancelFileUpload(muid: string, fileId: string): void;   // no-op if already uploaded
static retryFileUpload(muid: string, fileId: string): void;    // no-op for rejected files
static clearUploadGroup(muid: string): void;                   // aborts in-flight; call after send/abandon
static getMaxAttachmentCount(): Promise<number>;               // app setting file.count.max; default 10
static sendMediaMessage(message: Object): Promise<...>;

// MediaUploadListener (constructed with a callback bundle; all optional)
onProgress?:     (fileId: string, loaded: number, total: number, percent: number) => void;
onFileUploaded?: (fileId: string, attachment: Attachment) => void;
onFileError?:    (fileId: string, error: CometChatException) => void;   // rejected (not retryable)
onFileFailure?:  (fileId: string, error: CometChatException) => void;   // failed (retryable)
onComplete?:     (result: UploadResult) => void;

interface UploadOptions { concurrency?: number; /* default 1 */ muid?: string; }
interface UploadResult {
  muid: string;
  successful: { fileId: string; attachment: Attachment }[];
  rejected:   { fileId: string; error: CometChatException }[];  // onFileError
  failed:     { fileId: string; error: CometChatException }[];  // onFileFailure
}

// MediaMessage
setCaption(text: string): void;
getCaption(): string;
getAttachments(): Array<Attachment>;
setAttachments(attachments: Array<Attachment>): void;
getMuid(): string;
setMuid(value: string): void;
```

## Mapping to design (services.md)
- `stage()` → `uploadFiles(files, listener, {muid?})` returns `{muid, fileIds}` (input order) ✅
- listener events → tile states (onFileError=rejected, onFileFailure=failed) ✅
- `onComplete(result)` → `canSend = result.successful.length > 0` ✅ (UploadResult carries `successful/rejected/failed`)
- count getter → `getMaxAttachmentCount()` (async, default 10) ✅ — note: **async Promise**, so the service caches it
- caption → `MediaMessage.setCaption(text)` ✅
- send → `setAttachments(successful.map(s => s.attachment))` then `sendMediaMessage` ✅

## Notes for U2
- `getMaxAttachmentCount()` is **async** — fetch once and cache (e.g., on first `stage`).
- `uploadFiles` returns `fileIds` in input order → seed tiles by zipping `files[i]` with `fileIds[i]`.
- `onComplete` reflects the whole group's settled state and may re-fire on each drain → keep idempotent.
- The `attachment` type for `AttachmentFile.attachment?` is `CometChat.Attachment`.
