# U1 Code Generation Plan — SDK upgrade + data model

**Unit**: U1 (SDK upgrade + extend `AttachmentFile`)
**Depends on**: — (foundational; gates U2/U3)
**Branch**: `feature/ENG-36752-multiple-attachment-single-message` (current)
**Tracking**: parent ENG-36752 (no sub-issues); commit `feat(ENG-36752): …`
**Maps**: requirements C-1, C-2, A-2 (enables FR-2/7/9)

## Steps

### Step 1 — Pre-flight recording (before any code)
- [x] Set Linear **ENG-36752 → In Progress**.
- [x] Comment on ENG-36752: "Starting U1 (SDK upgrade + data model)" + branch name.
- [x] Audit log: "Starting work on ENG-36752: U1".

### Step 2 — Install SDK beta
- [x] `npm install @cometchat/chat-sdk-javascript@4.1.12-beta --registry=https://npm.cloudsmith.io/cometchat/call-team/ --legacy-peer-deps`
- [x] Confirm `package.json` + lockfile updated to the beta.
- [x] If install fails (auth/registry/network): STOP, report, await guidance.

### Step 3 — Verify SDK upload surface (C-2 GATE)
- [x] Inspect installed typings/exports under `node_modules/@cometchat/chat-sdk-javascript` for: `uploadFiles`, `MediaUploadListener` (+ `onProgress/onFileUploaded/onFileError/onFileFailure/onComplete`), `cancelFileUpload`, `retryFileUpload`, `clearUploadGroup`, `MediaMessage.setAttachments`, `MediaMessage.setCaption`, max-file-count getter.
- [x] Record exact signatures in `aidlc-docs/construction/U1-sdk-model/code/sdk-surface-verification.md`.
- [x] **If absent/divergent from design**: STOP — flag for design revisit (do not proceed to Step 4).

### Step 4 — Extend `AttachmentFile`
- [x] Modify `cometchat-message-composer.types.ts` in place — add `fileId?`, `mimeType?`, `loaded?`, `total?`, `attachment?`; extend status union with `'failed' | 'rejected' | 'cancelled'` (keep legacy values; `'error'` deprecated alias). Use exact SDK `Attachment` type confirmed in Step 3.
- [x] [test subtask] Add a minimal type/shape spec (e.g., `cometchat-message-composer.types.spec.ts`) asserting the new optional fields + status values compile/are assignable.

### Step 5 — Compile check
- [x] `npx tsc --noEmit -p projects/cometchat-uikit/tsconfig.lib.json` — must be clean.
- [x] (If feasible) `npx vitest run` for the new type spec.

### Step 6 — Documentation subtask
- [x] Append SDK-bump note to a changelog draft in `aidlc-docs/construction/U1-sdk-model/code/changelog-note.md` (dependency: `@cometchat/chat-sdk-javascript@4.1.12-beta`).

### Step 7 — Record completion
- [x] `git commit` changed files: `feat(ENG-36752): U1 upgrade chat SDK to 4.1.12-beta and extend AttachmentFile`.
- [x] Comment on ENG-36752: summary + files changed.
- [x] Audit log entry (files changed, verification result).
- [x] Mark U1 complete in `aidlc-state.md`. (Linear status stays In Progress until the feature is further along / per later units.)

## Scope / file touch (≤10 files)
`package.json`, `package-lock.json`, `cometchat-message-composer.types.ts`, `cometchat-message-composer.types.spec.ts` (new), + 2 aidlc-docs notes. No public-api change.

## Out of scope for U1
Service logic, components, composer wiring, validation, l10n, theming (later units).
