# Units of Work — Composer Attachment Tray

> ⚠️ **REVISED 2026-07-01 by [../requirements/requirements-change-01-per-type-bubbles.md §7](../requirements/requirements-change-01-per-type-bubbles.md).** U1–U6 (composer tray) are DONE and largely stand, EXCEPT: **U5 send is reworked** (per-type messages + `batchId` in metadata + caption-on-last + `enableMultipleAttachments`) and **U3 audio tile** gets a visual update. A new **Phase 2** adds five per-type receive bubbles + message-list batch grouping + the `enableMultipleAttachments` message-list input. See the change doc for the revised unit list.

**Tracking decision (user):** Do NOT create Linear sub-issues. All work is tracked under the **parent ENG-36752** (progress comments on the parent; commits use `feat(ENG-36752): …`). This overrides the default "one sub-issue per unit" rule in linear-integration.
**Granularity (user Q1=A):** 6 units. Each includes a unit-test subtask and a documentation subtask (org rule). Sequential execution (one unit In Progress at a time).

---

## U1 — SDK upgrade + data model
- **Responsibility**: install `@cometchat/chat-sdk-javascript@4.1.12-beta` (cloudsmith registry); **verify** the upload surface exists and capture exact signatures (`uploadFiles`, `MediaUploadListener`, `cancelFileUpload`, `retryFileUpload`, `clearUploadGroup`, `MediaMessage.setAttachments/setCaption`, max-file-count getter); extend `AttachmentFile` in `cometchat-message-composer.types.ts`.
- **Files**: `package.json`, `package-lock.json`, `cometchat-message-composer.types.ts`, (optional) a local SDK typings shim if the beta lacks types.
- **Subtasks**: [test] type/compile check + minimal type spec · [doc] note SDK bump in changelog draft.
- **Acceptance**: project compiles against the beta; extended `AttachmentFile` available; **verification note** recorded; if signatures differ from design, raise before proceeding.
- **Depends on**: —  · **Maps**: C-1, C-2, A-2 (FR-2/7/9 enablement).

## U2 — `MediaUploadTrayService`
- **Responsibility**: composer-scoped service owning tray signals + SDK upload lifecycle (stage/cancel/remove/retry/clearAll, aggregate, single-sourced canSend, listener mapping, object-URL lifecycle, count validation).
- **Files**: `services/media-upload-tray.service.ts` (+ `.spec.ts`, `.property.spec.ts`).
- **Subtasks**: [test] unit + **property** specs (aggregate byte-weighted, canSend derivation, status transitions) · [doc] service JSDoc + API-reference note.
- **Acceptance**: all listener events map correctly; aggregate never averages; canSend true iff no `uploading` & ≥1 `uploaded`; URLs revoked; property tests pass.
- **Depends on**: U1 · **Maps**: FR-1,2,3,5,6,9,12; NFR-1,2,3.

## U3 — `CometChatAttachmentTile`
- **Responsibility**: presentational tile (image/video/file/audio) with progress ring, error, Retry/Remove, `✕` cancel; emits actions + `tileClick`. Bespoke markup per Figma spec; a11y.
- **Files**: `components/cometchat-attachment-tile/` → `*.component.ts/html/css`, `index.ts`, `*.spec.ts`, `*.property.spec.ts`, `*.stories.ts`.
- **Subtasks**: [test] unit + property (status→affordance mapping) · [doc] Storybook story + MDX stub.
- **Acceptance**: each type renders per spec; affordances reflect status; keyboard + ARIA + focus-visible; not exported from public-api.
- **Depends on**: U1 · **Maps**: FR-3,4,10; NFR-1,4.

## U4 — `CometChatAttachmentTray`
- **Responsibility**: container strip; injects service; renders tiles + aggregate bar + add affordance; maps tile outputs to service; opens `cometchat-fullscreen-viewer`; visible only when ≥1 tile.
- **Files**: `components/cometchat-attachment-tray/` → `*.component.ts/html/css`, `index.ts`, `*.spec.ts`, `*.stories.ts`.
- **Subtasks**: [test] unit (render/visibility/action wiring) · [doc] Storybook story + MDX stub.
- **Acceptance**: renders from service signals; actions call service; aggregate shown; fullscreen opens for successful media; not exported.
- **Depends on**: U2, U3 · **Maps**: FR-1,3,5,10; NFR-4.

## U5 — Composer integration
- **Responsibility**: provide `MediaUploadTrayService` in composer; mount `<cometchat-attachment-tray>`; mic-hide (`showVoiceButton && !hasTiles()`); send gating (`canSend` from tray when non-empty); multi-attachment **send branch** (one `MediaMessage` + `setAttachments` + `setCaption` + reuse `muid` → `sendMediaMessage` → `clearAll`); lifecycle clear on conversation switch/destroy; keep single-file path working; route picker/paste/drop to `stage()`.
- **Files**: `cometchat-message-composer.component.ts`, `.html`, `send-utils.ts`, `voice-utils.ts`/`file-utils.ts`, composer `*.spec.ts` updates.
- **Subtasks**: [test] update composer unit/property specs (mic-hide, send gating, single-file regression) · [doc] update composer MDX.
- **Acceptance**: mic hides/returns correctly; voice notes still standalone; send only when all `done`; one message sent with N attachments; N=1 + existing single-file unaffected.
- **Depends on**: U2, U4 · **Maps**: FR-6,7,8,11,12; NFR-6.

## U6 — Validation + localization + theming + docs/demo
- **Responsibility**: finalize count/size handling (SDK getter + onFileError surfacing); add new localization keys across `resources/*/translation.json` (reuse existing where possible); add `--cometchat-attachment-tray-*` / `--cometchat-attachment-tile-*` tokens (ask before adding to `css-variables.css`); MDX docs; sample-app demo of multi-attachment send.
- **Files**: `resources/<lang>/translation.json` (×19, bulk-setup exception), tile/tray `.css`, optional `css-variables.css`, `docs/components/*.mdx`, `projects/sample-app/*` demo.
- **Subtasks**: [test] validation/l10n specs · [doc] MDX + sample-app (this unit IS largely docs/demo).
- **Acceptance**: count/size errors localized; keys in all languages; tokens themed; docs + sample-app demonstrate the feature.
- **Depends on**: U5 · **Maps**: FR-9,13,14; NFR-1,5; recording-rule completeness (docs/story/sample-app).

---

## Per-unit lifecycle (since no sub-issues)
For each unit: comment on **ENG-36752** "Starting U#" → implement (test + doc subtasks) → `feat(ENG-36752): …` commit(s) → comment on ENG-36752 with files changed + summary. One unit at a time.
