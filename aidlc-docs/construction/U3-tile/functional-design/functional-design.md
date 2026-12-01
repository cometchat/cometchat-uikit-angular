# Functional Design — U3: CometChatAttachmentTile

Presentational ("dumb") component: renders one staged `AttachmentFile` by type with the right status affordance. No SDK, no service. Bespoke markup per the Figma spec (Q4=A).

## Component
- Selector `cometchat-attachment-tile`, standalone, `ChangeDetectionStrategy.OnPush`.
- Folder `src/lib/components/cometchat-attachment-tile/` (`*.component.ts/html/css`, `index.ts`, `*.spec.ts`, `*.property.spec.ts`, `*.stories.ts`). **Not** exported from `public-api.ts` (Q2=B).

## Inputs / Outputs
```ts
@Input({ required: true }) tile!: AttachmentFile;
@Output() cancelClick = new EventEmitter<AttachmentFile>();  // ✕ while uploading
@Output() removeClick = new EventEmitter<AttachmentFile>();  // ✕ when uploaded/rejected/cancelled
@Output() retryClick  = new EventEmitter<AttachmentFile>();  // central retry when failed
@Output() tileClick   = new EventEmitter<AttachmentFile>();  // open fullscreen (successful media)
```
Derived display values (type flags, `displaySize`, `displayType`) are **precomputed in a `tile` setter / ngOnChanges** — no function calls in the template (Angular best-practice rule).

## Layout by `tile.type` (per Figma spec)
- **image**: 72×72 square; background = `tile.thumbnailUrl`.
- **video**: 72×72 square; centered play overlay button.
- **file**: 200×72 horizontal card; colored file-type icon (mask-image) + name + type/extension.
- **audio**: 200×72 basic card (Q8=A): audio icon + name + duration. (Final visual refines in U6 when Pradeep's design lands.)

## Status → affordance (centered on image/video; in place of the file icon on file/audio)
| status | center | top-right (hover) |
|---|---|---|
| `uploading` | progress ring (`tile.uploadProgress`) | `✕` → `cancelClick` |
| `uploaded` | clean (media → clickable `tileClick`) | `✕` → `removeClick` |
| `failed` | error ⚠ + **Retry** → `retryClick` | `✕` → `removeClick` |
| `rejected` | error ⚠ (+ `errorMessage`) | `✕` → `removeClick` |
| `cancelled` | — | `✕` → `removeClick` |

Clicking a successful **image/video/audio** body → `tileClick` (fullscreen, opened by the tray in U4).

## Icons
Per `svg-icons.md`: render via `div` + `-webkit-mask-image`/`mask-image`, colored with icon color variables. Reuse existing assets (play, close, error, retry, file-type) — if a needed icon asset is missing, flag it (do not invent).

## Accessibility (NFR-4)
- `✕`, Retry are real `<button type="button">` with `[attr.aria-label]` (localized) + keyboard (native).
- Clickable media tile body: `role="button"`, `tabindex="0"`, `(keydown.enter)`/`(keydown.space)` → `tileClick`; `:focus-visible` ring.
- Progress conveyed with `role="progressbar"` + `aria-valuenow`.
- `data-testid` on interactive elements: `attachment-tile-cancel`, `attachment-tile-remove`, `attachment-tile-retry`, `attachment-tile-open` (automation rule).

## Security (NFR-1)
- `tile.name` / `tile.errorMessage` rendered via interpolation only (auto-escaped). `thumbnailUrl` used as CSS background / mask only.

## THEMING DECISION (needs approval — governance: confirm before adding CSS variables)
The Figma sizes (72px tile, 200px card, etc.) have **no existing global token**. Proposed: use **component-scoped CSS variables with literal fallbacks**, matching the existing `--cometchat-{component}-{prop}` pattern in the codebase, e.g.:
```css
.cometchat-attachment-tile--image { width: var(--cometchat-attachment-tile-size, 72px); height: var(--cometchat-attachment-tile-size, 72px); }
.cometchat-attachment-tile--file  { width: var(--cometchat-attachment-tile-card-width, 200px); }
```
Global token **values** (and dark-theme) are formalized in **U6**. Colors/spacing/radius/fonts that DO have tokens use them directly. (Alternative: hardcode dimensions, or add global tokens now — your call.)

## Tests
- Unit: renders correct layout per type; emits the right event per affordance/status; a11y attributes present.
- Property: status → affordance mapping is exhaustive/consistent (a pure `affordanceFor(status)` helper).
