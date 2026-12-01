# Component Methods & Interfaces (signatures only — logic detailed in Functional Design)

## Extended data model — `AttachmentFile` (Q3=B: extend in place)
File: `cometchat-message-composer.types.ts`
```ts
type AttachmentTileStatus =
  | 'pending' | 'uploading'           // existing
  | 'uploaded'                        // existing = success/"done"
  | 'failed'                          // NEW — onFileFailure (retryable → Retry)
  | 'rejected'                        // NEW — onFileError (not retryable → Remove)
  | 'cancelled';                      // NEW — user cancelled
  // NOTE: legacy 'error' retained as deprecated alias of 'failed' for back-compat.

interface AttachmentFile {
  id: string;                         // existing local id
  fileId?: string;                    // NEW — SDK-assigned id (tile key once known)
  file: File;
  type: 'image' | 'video' | 'audio' | 'file';
  name: string;
  size: number;
  mimeType?: string;                  // NEW
  thumbnailUrl?: string;              // local object URL → attachment.getUrl() when done
  uploadProgress: number;             // 0..100 (existing)
  loaded?: number;                    // NEW — bytes uploaded
  total?: number;                     // NEW — bytes total
  status: AttachmentTileStatus;
  errorMessage?: string;
  attachment?: CometChat.Attachment;  // NEW — set on onFileUploaded; what we send
}
```

## `CometChatAttachmentTile`
```ts
@Input() tile!: AttachmentFile;
@Output() cancelClick = new EventEmitter<AttachmentFile>();   // while uploading
@Output() removeClick = new EventEmitter<AttachmentFile>();   // uploaded / rejected
@Output() retryClick  = new EventEmitter<AttachmentFile>();   // failed
@Output() tileClick   = new EventEmitter<AttachmentFile>();   // open fullscreen (successful media)

// internal helpers (pure, template-friendly)
readonly isUploading = computed(...);   // tile.status === 'uploading'
readonly canRetry    = computed(...);   // 'failed'
readonly canRemove   = computed(...);   // 'uploaded' | 'rejected'
readonly isMedia     = computed(...);   // type === image|video|audio
formatBytes(n: number): string;         // reuse existing util if present
```

## `CometChatAttachmentTray`
```ts
private tray = inject(MediaUploadTrayService);

readonly tiles      = this.tray.tiles;       // Signal<AttachmentFile[]>
readonly aggregate  = this.tray.aggregate;   // Signal<{loaded,total,percent}>
readonly hasTiles   = this.tray.hasTiles;    // Signal<boolean>

@Output() addFilesClick = new EventEmitter<void>();
@Output() error         = new EventEmitter<CometChat.CometChatException>();

onCancel(t: AttachmentFile): void;   // → tray.cancel(t)
onRemove(t: AttachmentFile): void;   // → tray.remove(t)
onRetry(t: AttachmentFile): void;    // → tray.retry(t)
onTileClick(t: AttachmentFile): void;// open fullscreen viewer for successful media
trackByFileId(_i: number, t: AttachmentFile): string;
```

## `CometChatMessageComposerComponent` (modified members)
```ts
private mediaUploadTray = inject(MediaUploadTrayService);

// CHANGED computed — hide mic when tray non-empty
showVoiceButton = computed(() =>
  !this.composerText().trim().length && !this.isRecording() && !this.mediaUploadTray.hasTiles());

// CHANGED — gate send on all-uploaded when tray non-empty
canSend = computed(() =>
  this.mediaUploadTray.hasTiles()
    ? this.mediaUploadTray.canSend()
    : (this.composerText().trim().length > 0 || this.isRecording()));

// staging entrypoints route here (existing picker/paste/drop call this)
stageFiles(files: File[]): void;            // → mediaUploadTray.stage(files)

// send path (multi-attachment branch)
private sendStagedMessage(): Promise<void>; // build 1 MediaMessage (setAttachments + setCaption),
                                            // reuse muid → sendMediaMessage → tray.clearAll()
```
