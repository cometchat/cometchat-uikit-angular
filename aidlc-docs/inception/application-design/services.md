# Services — MediaUploadTrayService (NEW)

> Q1=A: a dedicated injectable service owns the staging state machine and wraps the SDK upload lifecycle.

## Provisioning / scope
- `@Injectable()` (NOT `providedIn: 'root'`). **Provided in `CometChatMessageComposerComponent.providers`** so each composer instance (main vs. thread) gets its **own** tray + `muid` (design doc §5.1 — one tray per composer; SDK namespaces `fileId`s under `muid`).

## State (signals)
```ts
private _tilesMap = signal<Map<string, AttachmentFile>>(new Map()); // key = fileId (or local id pre-fileId)
readonly tiles      = computed<AttachmentFile[]>(...);   // insertion-ordered array
readonly hasTiles   = computed(() => this.tiles().length > 0);
readonly aggregate  = computed(() => ({ loaded, total, percent })); // byte-weighted Σloaded/Σtotal — NOT averaged
private _canSend    = signal(false);                    // single-sourced (see onComplete/stage)
readonly canSend    = this._canSend.asReadonly();       // true when no tile 'uploading' && >=1 'uploaded'
private muid: string | null = null;
```

## Public methods
```ts
stage(files: File[]): void;
  // validate count (SDK getter + local maxAttachments) → reject excess with localized error;
  // setCanSend(false); call CometChat.uploadFiles(files, listener, muid ? {muid} : undefined);
  // capture muid + fileIds; seed tiles ('uploading', local thumb via object URL).

cancel(tile: AttachmentFile): void;   // cancelFileUpload(muid, fileId) → drop tile + revoke URL
remove(tile: AttachmentFile): void;   // cancelFileUpload (safe no-op if done) → drop tile + revoke URL
retry(tile: AttachmentFile): void;    // retryFileUpload(muid, fileId) → tile 'uploading'
clearAll(): void;                     // clearUploadGroup(muid) → reset map, muid, revoke all URLs
getSuccessfulAttachments(): CometChat.Attachment[]; // tiles where status==='uploaded'
getMuid(): string | null;
reset(): void;                        // lifecycle cleanup (conversation switch/destroy) = clearAll
```

## SDK upload listener mapping (`MediaUploadListener` from 4.1.12-beta)
| SDK event | Tile effect |
|---|---|
| `onProgress(fileId, loaded, total, percent)` | update `loaded/total/uploadProgress` |
| `onFileUploaded(fileId, attachment)` | `status='uploaded'`, `percent=100`, `attachment`, `thumbnailUrl=attachment.getUrl()` |
| `onFileError(fileId, error)` | `status='rejected'` (not retryable → Remove), `errorMessage` |
| `onFileFailure(fileId, error)` | `status='failed'` (retryable → Retry), `errorMessage` |
| `onComplete(result)` | `setCanSend(result.successful.length > 0)` — **idempotent**; may re-fire on each drain; de-dupe any toast/announcer |

## canSend single-sourcing
- Enabled **only** in `onComplete`. Disabled in `stage()` (new files in flight) and whenever a cancel/remove empties the tray. Never toggled inside `onProgress`.

## Validation (FR-9)
- **Count**: read max from the SDK getter; the **service** rejects over-limit before `uploadFiles` (UIKit-side), and the SDK re-checks on `sendMediaMessage`. Falls back to existing `maxAttachments` if the getter is unavailable.
- **Size**: enforced by SDK `uploadFiles` → surfaced via `onFileError` → tile `rejected`. UIKit shows the existing localized size-error string.

## Security (NFR-1)
- Create object URLs for local preview; **revoke** on remove/cancel/clear/send (no leaks).
- Treat `file.name` / caption as untrusted — rendered via Angular interpolation (auto-escaped); never `innerHTML`.

## Reused services
- `CometChatLocalize` (error/count strings), `LiveAnnouncerService` (a11y announcements), existing `MessageComposerService` (final `sendMediaMessage` call may stay there; the tray service supplies attachments + caption + muid).
