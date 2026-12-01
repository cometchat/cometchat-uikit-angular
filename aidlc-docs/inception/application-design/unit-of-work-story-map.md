# Requirements → Unit Map

> No formal user stories were generated (skipped per execution plan). This maps `requirements.md` FRs/NFRs to units, ensuring full coverage.

## Functional Requirements
| Req | Description (short) | Unit(s) |
|---|---|---|
| FR-1 | Staging & accumulation (pick/paste/drop) | U2 (stage), U4 (UI), U5 (entrypoints) |
| FR-2 | Upload wiring (MediaUploadListener) | U1 (surface), U2 |
| FR-3 | Per-tile cancel/remove/retry | U2 (service), U3 (tile UI), U4 |
| FR-4 | Tile layouts (image/video/file/audio) | U3 |
| FR-5 | Aggregate progress bar | U2 (compute), U4 (render) |
| FR-6 | Send gating (all success) | U2 (canSend), U5 |
| FR-7 | Send one message (setAttachments + caption + muid) | U5 |
| FR-8 | Mic-hide; voice standalone | U5 |
| FR-9 | Count/size validation | U1 (getter), U2 (count), U6 (size surfacing/l10n) |
| FR-10 | Fullscreen from tile | U3 (emit), U4 (open viewer) |
| FR-11 | Shared caption = composer text | U5 |
| FR-12 | Lifecycle cleanup (clearUploadGroup) | U2 (clearAll), U5 (wire) |
| FR-13 | Localization | U6 (+ keys used in U3/U4) |
| FR-14 | Theming tokens | U6 (+ tile/tray css in U3/U4) |

## Non-Functional Requirements
| Req | Description | Unit(s) |
|---|---|---|
| NFR-1 | Security (sanitize, object-URL revoke, validation) | U2, U3, U6 |
| NFR-2 | Property-based testing | U2, U3 |
| NFR-3 | Performance (signals/OnPush/trackBy/throttle) | U2, U3, U4 |
| NFR-4 | Accessibility (kbd/ARIA/focus/announcer) | U3, U4 |
| NFR-5 | i18n | U6 |
| NFR-6 | No new public API; backward compatible | U5 (+ all: nothing added to public-api) |
| NFR-7 | Coding standards / Angular best practices | all units |

## Coverage check
- Every FR (1–14) and NFR (1–7) is assigned to ≥1 unit. ✅
- Recording-rule completeness (tests/docs/story/sample-app) is embedded as subtasks (U1–U5) and concentrated in U6. ✅
