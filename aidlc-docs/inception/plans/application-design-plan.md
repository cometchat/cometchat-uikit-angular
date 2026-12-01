# Application Design Plan — Composer Attachment Tray

**How to answer:** fill the letter after each `[Answer]:` tag (use `X) Other` to type your own). Reply **"done"** when finished. Each option lists my recommendation; the first option is the recommended one.

**Scope recap:** new `CometChatAttachmentTray` + `CometChatAttachmentTile`, a tray state/upload layer, and wiring into `CometChatMessageComposerComponent` (mic-hide, send gating, one-message send). Built against `@cometchat/chat-sdk-javascript@4.1.12-beta`. No new public `@Input`s on the composer (Q7=C).

---

## Part A — Design artifacts to be generated (after answers)
- [ ] `application-design/components.md` — component definitions + responsibilities
- [ ] `application-design/component-methods.md` — method/interface signatures
- [ ] `application-design/services.md` — service/state-orchestration design
- [ ] `application-design/component-dependency.md` — dependencies + communication
- [ ] `application-design/application-design.md` — consolidated overview
- [ ] Validate completeness & consistency

---

## Part B — Design decision questions

## Question 1 — Tray state + SDK upload orchestration ownership
Where should the staging state machine (tiles, aggregate, canSend) and the `uploadFiles`/`MediaUploadListener` lifecycle live?

A) A new dedicated injectable service `MediaUploadTrayService` (provided at the composer level) that owns tray state via signals and wraps all SDK upload calls — best for OnPush, testability, and property-based tests (Recommended)
B) Component-local signals inside `CometChatMessageComposerComponent` + a co-located helper util file; no new service
C) Extend the existing `MessageComposerService`
X) Other (describe after [Answer]:)

[Answer]: 
A
---

## Question 2 — Publicity / export of the new components
Should the two new components be public API?

A) Export `CometChatAttachmentTray` and `CometChatAttachmentTile` from `public-api.ts` as first-class, individually overridable components (matches the design doc's "first-class, named" intent) (Recommended)
B) Keep them internal to the composer (not exported) for now; expose later if needed
X) Other (describe after [Answer]:)

[Answer]: 
b
---

## Question 3 — Staged-item data model
The current `AttachmentFile` lacks `fileId`, `mimeType`, byte `loaded/total`, and the `rejected` vs `failed` distinction.

A) Introduce a new `AttachmentTile` interface (`fileId, name, size, mimeType, percent, loaded, total, status: 'uploading'|'done'|'failed'|'rejected'|'cancelled', thumbUrl?, attachment?, error?`) and migrate the composer to it; retire `AttachmentFile` internally (Recommended — matches the design-doc state model)
B) Extend the existing `AttachmentFile` interface in place with the missing fields (less churn, but keeps legacy shape)
X) Other (describe after [Answer]:)

[Answer]: 
B
---

## Question 4 — Tile rendering approach
How to render the four tile types (image, video, file, audio)?

A) Bespoke tile markup for all types (image/video square tiles, file/audio horizontal cards) following the provided Figma CSS spec — closest pixel match (Recommended)
B) Reuse base elements where possible (`cometchat-list-item` for file/audio cards; bespoke for image/video squares)
X) Other (describe after [Answer]:)

[Answer]: 
a
---

## Question 5 — Fullscreen open from a tray tile
Clicking a successful image/video/audio tile opens fullscreen.

A) Reuse the existing `cometchat-fullscreen-viewer` (`CometChatFullscreenViewerComponent`) (Recommended)
B) New lightweight preview overlay scoped to the tray
X) Other (describe after [Answer]:)

[Answer]: 
a
---

## Question 6 — Caption source for the single message
The message carries one shared caption (`setCaption`).

A) Use the existing composer text input as the shared caption — no new UI (Recommended; matches assumption A-1)
B) Add a dedicated caption field inside the tray
X) Other (describe after [Answer]:)
a
[Answer]: 
