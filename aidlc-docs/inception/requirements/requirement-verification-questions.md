# Requirements Verification Questions — Multiple Attachments in a Single Message (Angular UI Kit)

**How to answer:** write your choice letter(s) after each `[Answer]:` tag. `X) Other` lets you type a custom answer after the tag. When finished, reply **"done"**.

**Context:** Feature = Multiple Attachments in a Single Message. Per your earlier decision this run focuses first on the **Composer Attachment Tray** (`CometChatAttachmentTray` + `CometChatAttachmentTile`). Parent Linear issue: **ENG-36752**. Key constraint from reverse engineering: the design-doc SDK upload surface (`uploadFiles`, `MediaUploadListener`, `cancel/retry/clearUploadGroup`, `muid`, `setAttachments`) is **not** in the installed SDK (`^4.1.11`) and is owned by **ENG-36751 (JS SDK)**.

---

## Question 1 — Security Extensions
Should security extension rules be enforced for this project?

A) Yes — enforce all SECURITY rules as blocking constraints (recommended for production-grade applications)
B) No — skip all SECURITY rules (suitable for PoCs, prototypes, and experimental projects)
X) Other (please describe after [Answer]: tag below)

[Answer]: 
A
---

## Question 2 — Property-Based Testing Extension
Should property-based testing (PBT) rules be enforced for this project? (Note: this repo already uses many `*.property.spec.ts` files.)

A) Yes — enforce all PBT rules as blocking constraints (recommended for projects with business logic, data transformations, serialization, or stateful components)
B) Partial — enforce PBT rules only for pure functions and serialization round-trips
C) No — skip all PBT rules (suitable for simple CRUD, UI-only projects, or thin integration layers)
X) Other (please describe after [Answer]: tag below)

[Answer]: 
A
---

## Question 3 — SDK upload-surface dependency strategy (most important)
The composer tray needs the design-doc upload API, which does not exist yet (ENG-36751). How should we proceed?

A) Build the tray against a typed **UIKit-side adapter/interface** mirroring the design-doc SDK contract, with a mock/dev implementation, and swap to the real SDK when ENG-36751 ships — unblocks Angular now
B) Pause Angular implementation until the JS SDK ships the real API
C) Implement a temporary UIKit-side upload manager (no SDK changes) that uploads each file and assembles the message
X) Other (please describe after [Answer]: tag below)

[Answer]: 
you may install npm install @cometchat/chat-sdk-javascript@4.1.12-beta --registry=https://npm.cloudsmith.io/cometchat/call-team/
and 
https://linear.app/cometchat/issue/ENG-36751/js-sdk-multiple-attachments-in-a-single-mediamessage-presigned-upload
---

## Question 4 — Scope of THIS AI-DLC run
How much should this run cover before we stop and plan the next?

A) Composer Attachment Tray only (tray + tile + `MediaUploadListener` wiring + mic-hide + send gating); defer GalleryBubble, previews, viewer, theming/l10n polish to later runs
B) Tray + multi-attachment GalleryBubble (send + receive) this run
C) Full feature (tray, bubble, previews, viewer, validation, theming, l10n) in one run
X) Other (please describe after [Answer]: tag below)

[Answer]: 
A
---

## Question 5 — Send model for "one message with N attachments" (interim, given the SDK gap)
The installed SDK sends one file per message. Target is one message with all attachments.

A) Tray builds ONE message via the adapter; actual network send sits behind the adapter so it works once the SDK lands (mock/dev send until then)
B) Interim: keep today's behavior (N separate MediaMessages), switch to single-message when SDK ready
C) Pack attachments into message metadata using the current SDK now (non-standard)
X) Other (please describe after [Answer]: tag below)

[Answer]: 
you may install npm install @cometchat/chat-sdk-javascript@4.1.12-beta --registry=https://npm.cloudsmith.io/cometchat/call-team/
---

## Question 6 — Interim file count / size validation
Design doc: file **count** checked in UIKit **and** SDK; file **size** checked in SDK `uploadFiles`. The SDK getters don't exist yet.

A) Enforce both count and size **UIKit-side now** using existing inputs (`maxAttachments`, `maxFileSize`, `FILE_SIZE_LIMITS`); move size to the SDK when available
B) Only enforce what the SDK exposes; skip UIKit-side interim checks
C) Enforce **count** UIKit-side now; defer **size** entirely to the SDK
X) Other (please describe after [Answer]: tag below)

[Answer]: 
you may install npm install @cometchat/chat-sdk-javascript@4.1.12-beta --registry=https://npm.cloudsmith.io/cometchat/call-team/
---

## Question 7 — Public configuration / customization surface for the tray
What should the tray expose on `CometChatMessageComposer` now?

A) Minimal — no new public `@Input`s yet; internal behavior only, add config later
B) Add documented `@Input`s now: e.g. `sendMode` (`'all' | 'partial'`), `showAggregateBar`, `maxVisibleTiles`, custom tile template slot
C) Reuse existing composer inputs only (`maxAttachments`, `allowedFileTypes`, `maxFileSize`, `showAttachmentPreview`, `enableDragDrop`)
X) Other (please describe after [Answer]: tag below)

[Answer]: 
C
---

## Question 8 — Audio / voice tile in the tray (Pradeep's design is TBD)
How to handle the staged audio tile while its visual design isn't finalized?

A) Render a basic functional audio tile now (icon + name + duration), refine when design lands
B) Defer the audio-in-tray tile this run; support image / video / file tiles only
C) Reuse existing audio-bubble styling as the interim tile
X) Other (please describe after [Answer]: tag below)

[Answer]: 
A
---

## Question 9 — Aggregate progress bar (design doc §5.4 marks it "optional")

A) Include the byte-weighted aggregate progress bar now
B) Omit for now; per-tile progress only
X) Other (please describe after [Answer]: tag below)

[Answer]: 
A
---

## Question 10 — Existing single-file send behavior

A) Keep existing single-file send working; the new tray is just the path when ≥1 file is staged (N=1 = a one-tile tray)
B) Replace the existing path entirely with the tray
X) Other (please describe after [Answer]: tag below)

[Answer]: 
A