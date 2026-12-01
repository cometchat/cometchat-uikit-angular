# U2 Code Generation Plan — MediaUploadTrayService

**Unit**: U2 · **Depends on**: U1 (done) · **Blocks**: U4, U5
**Branch**: `feature/ENG-36752-multiple-attachment-single-message` · **Commit**: `feat(ENG-36752): …`
**Maps**: FR-1,2,3,5,6,9,12; NFR-1,2,3

## Steps

### Step 1 — Pre-flight
- [x] ENG-36752 already In Progress; audit log "Starting U2".

### Step 2 — Service implementation
- [x] Create `projects/cometchat-uikit/src/lib/services/media-upload-tray.service.ts`:
  - `@Injectable()` (provided later in composer), signals state (`_tilesMap`, `tiles`, `hasTiles`, `aggregate`, `_canSend`/`canSend`), `muid`, cached `maxCount`.
  - Exported pure helpers: `computeAggregate(tiles)`, `deriveCanSend(tiles)`, `detectAttachmentType(mimeType)`.
  - Methods: `stage`, `cancel`, `remove`, `retry`, `clearAll`, `getSuccessfulAttachments`, `getMuid`, `reset`; private `patchTile`, `localPreview`.
  - SDK `MediaUploadListener` wired per functional design; object-URL lifecycle (revoke on remove/cancel/clear/replace).
  - Localized count-error via `CometChatLocalize` (reuse existing key if present — search first; only add in U6 if missing).

### Step 3 — Unit tests
- [x] `media-upload-tray.service.spec.ts` — mock `CometChat` static methods; assert: stage seeds tiles by fileId; listener events patch tiles (uploaded/rejected/failed); cancel/remove/clearAll mutate map + revoke URLs; canSend set by onComplete; count validation rejects excess; getSuccessfulAttachments returns uploaded attachments.

### Step 4 — Property tests (NFR-2)
- [x] `media-upload-tray.service.property.spec.ts` — properties:
  - `computeAggregate`: percent = round(Σloaded/Σtotal·100); equals 0 when Σtotal=0; never the mean of per-tile percents (counter-example guard with mixed sizes); monotonic non-decreasing as `loaded` rises.
  - `deriveCanSend`: true iff no tile `uploading` AND ≥1 `uploaded`; false if any `uploading`.

### Step 5 — Verify
- [x] `npx tsc --noEmit -p projects/cometchat-uikit/tsconfig.lib.json` clean.
- [x] `npx vitest run …/services/media-upload-tray.service*.spec.ts` green.

### Step 6 — Record
- [x] `feat(ENG-36752): U2 add MediaUploadTrayService (staging state machine + SDK upload wiring)`.
- [x] Comment on ENG-36752 (summary + files). Audit log. Mark U2 complete in aidlc-state.

## Files (≤10)
- `services/media-upload-tray.service.ts` (new)
- `services/media-upload-tray.service.spec.ts` (new)
- `services/media-upload-tray.service.property.spec.ts` (new)
- aidlc-docs U2 notes
> No `public-api.ts` change (internal). No component/template/CSS in U2 (that's U3/U4). Still **not** visible in the UI after U2.

## Out of scope for U2
Tile/tray components (U3/U4), composer wiring (U5), l10n key additions/theming (U6).
