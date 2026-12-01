# Functional Design — U2: MediaUploadTrayService

**Adaptive depth:** the service was specified in `application-design/services.md` and the SDK contract is verified (`U1 .../sdk-surface-verification.md`). No open ambiguities → no question round.

## Location & provisioning
- `projects/cometchat-uikit/src/lib/services/media-upload-tray.service.ts`
- `@Injectable()` (NOT root). Provided in `CometChatMessageComposerComponent.providers` (U5) → one instance + one `muid` per composer. **Not** exported from `public-api.ts` (internal).

## State (signals)
```ts
private _tilesMap = signal<Map<string, AttachmentFile>>(new Map());  // key = fileId
readonly tiles     = computed(() => [...this._tilesMap().values()]); // insertion order
readonly hasTiles  = computed(() => this._tilesMap().size > 0);
readonly aggregate = computed(() => computeAggregate(this.tiles())); // {loaded,total,percent}
private _canSend   = signal(false);
readonly canSend   = this._canSend.asReadonly();
private muid: string | null = null;
private maxCount: number | null = null;   // cached getMaxAttachmentCount()
```

## Pure helpers (exported for property tests — NFR-2)
```ts
computeAggregate(tiles): { loaded; total; percent }   // Σloaded/Σtotal; percent=round(Σloaded/Σtotal*100); 0 when total=0. NEVER averages percents.
deriveCanSend(tiles): boolean                         // true iff NO tile 'uploading' AND >=1 'uploaded'
detectAttachmentType(mimeType): 'image'|'video'|'audio'|'file'
```
> `_canSend` is set from the SDK `onComplete` (single source). `deriveCanSend` is the pure spec the property tests assert and is also used to recompute after cancel/remove empties the set.

## Methods (behaviour)
| Method | Behaviour |
|---|---|
| `async stage(files)` | cache `maxCount` (await `getMaxAttachmentCount()` once, default 10 on failure); if `currentCount + files.length > maxCount` → reject the excess, emit a localized count error, keep within limit; `setCanSend(false)`; `CometChat.uploadFiles(accepted, listener, muid?{muid}:undefined)` → capture `muid`+`fileIds`; for each accepted file create an `AttachmentFile` (`fileId`, `status:'uploading'`, `uploadProgress:0`, `mimeType`, `type=detect`, `thumbnailUrl=localPreview(file)`) keyed by `fileId`. |
| `cancel(tile)` | `CometChat.cancelFileUpload(muid, fileId)`; revoke object URL; delete tile; `_canSend.set(deriveCanSend(tiles))`. |
| `remove(tile)` | same as cancel (SDK cancel is a no-op once uploaded). |
| `retry(tile)` | `CometChat.retryFileUpload(muid, fileId)`; patch tile `status:'uploading'`, clear `errorMessage`; `setCanSend(false)`. |
| `clearAll()` | if `muid` → `CometChat.clearUploadGroup(muid)`; revoke all URLs; clear map; `muid=null`; `_canSend.set(false)`. |
| `getSuccessfulAttachments()` | tiles where `status==='uploaded'` → `tile.attachment!`. |
| `getMuid()` | `muid`. |
| `reset()` | alias of `clearAll()` (lifecycle cleanup). |

## SDK listener mapping (built once)
```
onProgress(fileId, loaded, total, percent) -> patchTile(fileId, {loaded,total,uploadProgress:percent})
onFileUploaded(fileId, attachment)         -> revoke old objectURL; patchTile(fileId,{status:'uploaded',uploadProgress:100,attachment,thumbnailUrl:attachment.getUrl()})
onFileError(fileId, error)                 -> patchTile(fileId,{status:'rejected',errorMessage:error.message})
onFileFailure(fileId, error)               -> patchTile(fileId,{status:'failed',errorMessage:error.message})
onComplete(result)                         -> _canSend.set(result.successful.length > 0)   // idempotent; may re-fire
```
`patchTile` updates the map immutably (new Map) so signals fire; ignores unknown `fileId` (already removed).

## NFR (light)
- **Security (NFR-1)**: object URLs created only for image/video local preview; **revoked** on remove/cancel/clear and when replaced by `attachment.getUrl()` on upload. `errorMessage`/names are plain strings rendered later via interpolation (no innerHTML).
- **PBT (NFR-2)**: property specs over `computeAggregate` (byte-weighted, monotonic in loaded, 0-guard) and `deriveCanSend` (status-combination truth table).
- **Perf (NFR-3)**: signals + immutable Map; relies on SDK `onProgress` throttling.

## Error handling
- `uploadFiles`/SDK throwing → caught, emit error, tiles not seeded. `getMaxAttachmentCount()` rejection → fallback 10.
