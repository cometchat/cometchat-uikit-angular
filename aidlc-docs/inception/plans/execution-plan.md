# Execution Plan — Composer Attachment Tray (Multiple Attachments, Angular)

## Change Impact Assessment
- **User-facing changes**: Yes — new composer staging tray (tiles, progress, cancel/remove/retry, aggregate bar, send gating, mic-hide).
- **Structural changes**: Moderate — 2 new components + a tray state model/service; wiring into `CometChatMessageComposerComponent`; new exports in `public-api.ts`.
- **Data model changes**: Yes (client-side) — new tray/tile state model; one `MediaMessage` with `setAttachments` via SDK 4.1.12-beta. No database.
- **API changes**: No new **public** `@Input`s (Q7=C). New components/types added to library exports. Internal SDK upload contract consumed.
- **NFR impact**: Yes — Security (enabled), Property-Based Testing (enabled), accessibility, performance (async upload lifecycle).

## Risk Assessment
- **Risk Level**: Medium — multiple composer helper modules touched; async per-file upload state machine; dependency on an SDK **beta**.
- **Rollback Complexity**: Moderate — additive components + a contained set of composer wiring edits; revertable, but SDK version bump is part of it.

## Phases to Execute

### INCEPTION PHASE
- [x] Workspace Detection (COMPLETED)
- [x] Reverse Engineering — scoped (COMPLETED + APPROVED)
- [x] Requirements Analysis (COMPLETED + APPROVED)
- [ ] User Stories — **SKIP**
  - **Rationale**: Single-subsystem, well-specified feature backed by a design doc, screenshots, CSS spec, and discussion points; `requirements.md` already carries acceptance criteria. Formal personas/stories add overhead without new information. (User may request inclusion.)
- [x] Execution Plan (IN PROGRESS)
- [ ] Application Design — **EXECUTE**
  - **Rationale**: New components (`CometChatAttachmentTray`, `CometChatAttachmentTile`), a tray state model, an upload-listener wiring layer, and composer integration points all need defined methods, state shape, and dependencies.
- [ ] Units Generation — **EXECUTE**
  - **Rationale**: Work exceeds one task under org limits (max 5h / 10 files). Needs decomposition into reviewable units that become Linear sub-issues under ENG-36752.

### CONSTRUCTION PHASE (per unit)
- [ ] Functional Design — **EXECUTE** (per component-bearing unit)
  - **Rationale**: Define tile/tray inputs-outputs, state transitions, SDK call mapping, send flow.
- [ ] NFR Requirements — **EXECUTE** (light)
  - **Rationale**: Security + PBT are enabled (blocking); plus a11y/perf. Capture concrete NFR acceptance per unit.
- [ ] NFR Design — **EXECUTE** (light)
  - **Rationale**: Object-URL lifecycle/sanitization design; property-test invariants; a11y semantics.
- [ ] Infrastructure Design — **SKIP**
  - **Rationale**: Client library only; no infra/deploy. Upload transport owned by SDK/backend (out of scope).
- [ ] Code Generation — **EXECUTE** (ALWAYS)
- [ ] Build and Test — **EXECUTE** (ALWAYS)

### OPERATIONS PHASE
- [ ] Operations — PLACEHOLDER (n/a)

## Workflow Visualization (text)
```
Workspace Detection [DONE]
   -> Reverse Engineering (scoped) [DONE/APPROVED]
   -> Requirements Analysis [DONE/APPROVED]
   -> User Stories [SKIP]
   -> Workflow Planning [THIS STEP]
   -> Application Design [EXECUTE]
   -> Units Generation [EXECUTE]  -> create Linear sub-issues under ENG-36752
   -> CONSTRUCTION (per unit):
        Functional Design [EXECUTE]
        NFR Requirements [EXECUTE-light]
        NFR Design [EXECUTE-light]
        Infrastructure Design [SKIP]
        Code Generation [EXECUTE]
   -> Build and Test [EXECUTE]
```

## Provisional Unit Breakdown (to be finalized in Units Generation)
1. **SDK upgrade + typings** — install `@cometchat/chat-sdk-javascript@4.1.12-beta`, verify/declare the upload surface, max-file-count getter.
2. **Tray state model + upload service** — state machine, `MediaUploadListener` wiring, aggregate, `canSend` (+ property tests).
3. **`CometChatAttachmentTile`** — image/video/file/(basic)audio tile, progress/error/retry affordances, fullscreen-on-click.
4. **`CometChatAttachmentTray`** — strip, aggregate bar, accumulate (pick/paste/drop), actions.
5. **Composer integration** — mount tray, mic-hide, send gating, one-message send + `muid`/`clearUploadGroup`, single-file compatibility.
6. **Validation + localization + theming** — count/size handling, l10n keys, `--cometchat-attachment-*` tokens.
7. **Tests + docs/story/sample-app** — unit + property specs, MDX/Storybook/sample-app per recording rules.

> Final unit count/sequencing (respecting 5h / 10-file limits and dependencies) is set in Units Generation.

## Estimated Timeline
- **Inception remaining**: Application Design + Units Generation (2 gated stages).
- **Construction**: ~6–7 units, each gated; sequential per org rule (one task In Progress at a time).

## Success Criteria
- **Primary Goal**: A working Composer Attachment Tray that stages N files and sends one `MediaMessage`, per requirements.md acceptance criteria.
- **Key Deliverables**: `CometChatAttachmentTray`, `CometChatAttachmentTile`, tray state/service, composer wiring (mic-hide + send gating), validation, theming/l10n, unit + property tests, docs/story/sample-app updates, Linear sub-issues + traceable commits.
