# Unit Dependency Matrix

| Unit | Depends on | Blocks | Can start when |
|---|---|---|---|
| U1 — SDK + model | — | U2, U3 | now (first) |
| U2 — TrayService | U1 | U4, U5 | U1 done |
| U3 — Tile | U1 | U4 | U1 done (parallelizable with U2) |
| U4 — Tray | U2, U3 | U5 | U2 + U3 done |
| U5 — Composer integration | U2, U4 | U6 | U4 done |
| U6 — Validation/l10n/theming/docs | U5 | — | U5 done |

## Execution order (sequential, per org one-task-at-a-time rule)
```
U1 -> U2 -> U3 -> U4 -> U5 -> U6
```
(U2 and U3 are technically parallelizable after U1, but org rules require one unit In Progress at a time, so they run in sequence.)

## Critical path
U1 → U2 → U4 → U5 → U6 (U3 feeds U4).

## Cross-cutting note
- U1 is a hard gate: the SDK surface must be verified before U2 (service) can bind to real signatures. A mismatch sends us back to `services.md` (design revisit), not forward.
- Tests + docs are subtasks **within** each unit (not a trailing unit), except U6 which is itself the bulk-l10n/theming/docs/demo unit.
