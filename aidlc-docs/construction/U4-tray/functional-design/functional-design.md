# Functional Design — U4: CometChatAttachmentTray

Container/strip that renders staged tiles from `MediaUploadTrayService`, shows the byte-weighted aggregate bar, wires tile actions to the service, and opens fullscreen for a successful media tile. No open questions (design fixed in `application-design`).

## Component
- Selector `cometchat-attachment-tray`, standalone, `OnPush`. Folder `components/cometchat-attachment-tray/` (`*.component.ts/html/css`, `index.ts`, `*.spec.ts`, `*.stories.ts`). **Internal** (not in `public-api.ts`).
- `imports`: `CommonModule`, `CometChatAttachmentTileComponent`, `CometChatFullscreenViewerComponent`, `TranslatePipe`.
- `readonly tray = inject(MediaUploadTrayService)` — the same composer-scoped instance (provided by the composer in U5). Tests/Storybook provide a stub via the class token.

## Inputs / Outputs
- No new public `@Input`s (Q7=C).
- `@Output() addFilesClick = new EventEmitter<void>()` — delegates to the composer's existing picker.
- `@Output() error = new EventEmitter<CometChat.CometChatException>()` (reserved; surface viewer/tile errors).

## Template
- Root renders content only when `tray.hasTiles()` (visible only with ≥1 tile).
- **Tiles**: horizontally-scrolling row — `@for (t of tray.tiles(); track t.fileId)` → `<cometchat-attachment-tile [tile]="t" (cancelClick)="tray.cancel($event)" (removeClick)="tray.remove($event)" (retryClick)="tray.retry($event)" (tileClick)="openViewer($event)">`.
- **Add** affordance: a `+` button → `addFilesClick` (aria-labelled).
- **Aggregate bar** (Q9=A): thin bar; width = `tray.aggregate().percent%`; byte label from `aggregate()` (loaded/total). Shown while any tile is uploading.
- **Notice**: if `tray.notice()`, show a small localized message (count-limit).
- **Fullscreen viewer**: `<cometchat-fullscreen-viewer [isOpen]="viewer().open" [url]="viewer().url" [mediaType]="viewer().mediaType" [fileName]="viewer().fileName" (closeClick)="closeViewer()">`.

## Behaviour
- `openViewer(tile)`: set `viewer = { open:true, url: tile.attachment?.getUrl() ?? tile.thumbnailUrl, mediaType: tile.type==='video'?'video':'image', fileName: tile.name }`. (Single-item open; the full image+video pager + "download all" is the deferred viewer extension, out of scope this run.)
- `closeViewer()`: `viewer.open = false`.
- Tile action outputs map directly to `tray.cancel/remove/retry` (no local state).

## NFR
- **Perf (NFR-3)**: `@for … track t.fileId`; signals + OnPush.
- **A11y (NFR-4)**: tiles row `role="list"` / tiles `role="listitem"` (or a labelled group); Add button keyboard + aria-label (`message_composer_add_attachment` — exists); aggregate bar `role="progressbar"`; viewer owns its own a11y. `data-testid="attachment-tray-add"`.
- **Security (NFR-1)**: URLs used only as viewer inputs / CSS; no innerHTML.

## Tests
- Unit: hidden when empty; renders one tile per service tile; tile outputs call the right service methods; aggregate bar reflects `aggregate().percent`; add button emits `addFilesClick`; `openViewer/closeViewer` toggle the viewer.
- (No property spec — logic is orchestration; pure math already covered in U2.)
