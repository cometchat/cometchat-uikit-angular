# U5 Code Generation Plan — Composer integration

**Unit**: U5 · **Depends on**: U2 (service), U4 (tray) · **Blocks**: U6
**Branch**: `feature/ENG-36752-multiple-attachment-single-message` · **Commit**: `feat(ENG-36752): …`
**Maps**: FR-6, FR-7, FR-8, FR-11, FR-12; NFR-6
**Assumes Q1=A (replace).** If you pick B/C I revise before coding.
**Visible?** YES — after this unit, `npm start` (sample app) → open a chat → attach files → tray + send works end-to-end.

## Steps

### Step 1 — Pre-flight
- [x] ENG-36752 In Progress; audit "Starting U5".

### Step 2 — Wire service + tray
- [x] `cometchat-message-composer.component.ts`: add `MediaUploadTrayService` to `providers`; add `CometChatAttachmentTrayComponent` to `imports`; inject `mediaUploadTray`.
- [x] Update `showVoiceButton` + `canSend` computeds (per functional design).
- [x] Route `processFiles(files)` → `this.mediaUploadTray.stage(files)`.

### Step 3 — Template
- [x] `cometchat-message-composer.component.html`: mount `<cometchat-attachment-tray (addFilesClick)="handleAttachmentButtonClick()">` above the input row (both layout branches). Verify mic/send swap driven by the updated computeds.

### Step 4 — Send branch
- [x] Add `sendStagedMessage()` (in composer or `send-utils.ts`): build one `MediaMessage` (attachments + caption + muid + parent/quoted), `sendMediaMessage`, success → sound/announce/clear + `mediaUploadTray.clearAll()`, error → emit. Branch `handleSend()` on `mediaUploadTray.hasTiles()`.
- [x] Verify message `type` selection (single type, else 'file') against SDK expectations.

### Step 5 — Lifecycle
- [x] `mediaUploadTray.reset()` on receiver change (ngOnChanges user/group) and ngOnDestroy.

### Step 6 — Tests
- [x] Update/extend composer spec(s): mic-hide when tiles present; canSend from tray; processFiles→stage; handleSend→one message + clearAll; N=1 works; voice unaffected. Mock `MediaUploadTrayService` (or provide a stub).

### Step 7 — Verify
- [x] `tsc --noEmit` clean; `vitest run …/cometchat-message-composer` green (existing composer specs must still pass).

### Step 8 — Manual smoke (optional but recommended)
- [x] Note steps to verify in sample app (`npm start`): attach → tiles → progress → Send enables → one message; mic hidden while staging.

### Step 9 — Record
- [x] `feat(ENG-36752): U5 integrate attachment tray into message composer`; comment on ENG-36752; audit; mark U5 done.

## Files (target ≤10)
`cometchat-message-composer.component.ts`, `.component.html`, `send-utils.ts` (or new send method inline), composer `*.spec.ts` updates. + aidlc-docs.

## Risk & mitigation
Editing the large composer. Mitigation: additive changes only; legacy staging left intact (unused); run the full composer spec suite; no public API change.

## Out of scope
Validation polish, l10n translations for the 18 non-en languages, theming tokens, audio final design, docs/sample-app demo write-up (all U6).
