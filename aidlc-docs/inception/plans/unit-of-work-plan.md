# Unit of Work Plan — Composer Attachment Tray

**How to answer:** fill the letter after each `[Answer]:` (use `X) Other` for custom). Reply **"done"** when finished. First option is my recommendation.

---

## Part A — Artifacts to generate after approval
- [x] `application-design/unit-of-work.md` — unit definitions + responsibilities + subtasks
- [x] `application-design/unit-of-work-dependency.md` — dependency matrix
- [x] `application-design/unit-of-work-story-map.md` — requirements(FR/NFR) → unit mapping
- [x] Validate boundaries, dependencies, file-count limits

---

## Part B — Proposed decomposition (6 units)
Each unit ≤ ~5h / ≤ ~10 files and includes a **unit-test subtask** and a **documentation subtask** (org rule). Each becomes one Linear sub-issue under **ENG-36752**.

| Unit | Title | Key files (approx) | Depends on |
|---|---|---|---|
| **U1** | SDK upgrade + data model | `package.json`, lockfile, `cometchat-message-composer.types.ts` (extend `AttachmentFile`); verify SDK upload surface | — |
| **U2** | `MediaUploadTrayService` | `services/media-upload-tray.service.ts` (+ `.spec.ts`, `.property.spec.ts`) | U1 |
| **U3** | `CometChatAttachmentTile` | `components/cometchat-attachment-tile/*` (ts/html/css/index/spec/property.spec/stories) | U1 |
| **U4** | `CometChatAttachmentTray` | `components/cometchat-attachment-tray/*` (ts/html/css/index/spec/stories) | U2, U3 |
| **U5** | Composer integration | `cometchat-message-composer.component.ts/html`, `send-utils.ts`, `voice-utils.ts`/`file-utils.ts` (mic-hide, send gating, one-message send, lifecycle clear) + composer specs | U2, U4 |
| **U6** | Validation + l10n + theming + docs/demo | count/size handling; new keys across `resources/*/translation.json`; `--cometchat-attachment-*` tokens; MDX doc; sample-app demo | U5 |

> Note: U6 localization spans ~19 language files — treated under the org "scaffolding/bulk setup" exception to the 10-file limit.

---

## Part C — Planning questions

## Question 1 — Unit granularity
A) Confirm the **6-unit** breakdown above (Recommended)
B) Fewer/larger — merge U2–U5 into one "tray implementation" unit
C) Finer — split U5 (composer integration) and U6 (validation vs l10n vs theming vs docs) further
X) Other (describe after [Answer]:)

[Answer]: 
a
---

## Question 2 — Create Linear sub-issues now
After you approve the units, should I create the 6 sub-issues under ENG-36752 (Status: Todo, with dependency links)?
A) Yes — create all 6 now (Recommended)
B) No — I'll create them manually; just keep the plan in aidlc-docs
C) Create only U1 now; create the rest as we reach them
X) Other (describe after [Answer]:)

[Answer]: 
no dont ctreate more sub issues
---

## Question 3 — Assignee for the sub-issues
A) Me — Aanshi Singh (Recommended)
B) Someone else (name after [Answer]:)
C) Leave unassigned
X) Other (describe after [Answer]:)

[Answer]: 
o dont ctreate more sub issues
---

## Question 4 — Labels (existing labels only — governance forbids creating new ones)
A) `Angular` + `Web` (Recommended)
B) `Angular` + `Web` + `UI Kit`
C) `Angular` only
X) Other (list existing labels after [Answer]:)

[Answer]: 
o dont ctreate more sub issues
---

## Question 5 — Priority + estimate defaults
A) Priority **High**, estimates per complexity (U1=2, U2=3, U3=3, U4=3, U5=5, U6=3 points) (Recommended)
B) Priority **Medium**, same estimates
C) No priority / no estimates
X) Other (describe after [Answer]:)
o dont ctreate more sub issues
[Answer]: 
