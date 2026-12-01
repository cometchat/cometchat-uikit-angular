# Phase 2 Plan — receive-side per-type bubbles + batch grouping

**Date**: 2026-07-01 · **Depends on**: change-01 (composer per-type send + batchId, DONE)

## Receive-side architecture (from scoped RE)
- **`CometChatMessageList`** (`cometchat-message-list`) iterates messages via `computeMessagesWithDateSeparators()` → `computeMessagesWithDateSeparatorsImpl()` in `cometchat-message-list.message-state.ts`. **No consecutive/sender grouping exists today** — every message shows full avatar + name + time + receipt. **This is the hook for `batchId` grouping.**
- **`CometChatMessageBubble`** (`cometchat-message-bubble`) resolves the content via `getBubbleType()` + a template `@switch (contentType)`. It renders **leadingView (avatar)**, **headerView (sender name)**, **statusInfoView (time+receipt)**, gated by `hideAvatar` / `hideSenderName` / `hideStatusInfoView` / `hideTimestamp` / `hideReceipts` `@Input`s. So batch grouping = pass `hide*` flags from the list per message.
- **Metadata**: `message.getMetadata()?.['batchId']` reads our composer-set batch id. Same for `audioType`.

## ⚠️ Pivotal finding — the existing bubbles ALREADY render multiple attachments
`cometchat-image-bubble`, `-video-bubble`, `-audio-bubble`, `-file-bubble` each already handle **N attachments** (image/video grids + overflow; audio/file expandable lists) via `extractMediaAttachments()` / `extractAudioAttachments()`. Since the composer now sends **one message per type** (an images message with N images, etc.), those messages **already render correctly** through the existing bubbles.

**So the real gap is NOT "5 brand-new grid components"** — it is:
1. **Batch grouping** in the message list (avatar/name on first, status/time/receipt on last).
2. **Voice-note vs audio-file** distinction (metadata `audioType`) → a `VoiceNoteBubble`.
3. The **`enableMultipleAttachments`** flag (default **true**) on list + bubble.
4. Confirm the existing bubbles render **caption** (composer already sets it only on the last message).

## KEY DECISION — RESOLVED: **Path B (five new components)**
The brief defines the flag as "false → deprecated single-attachment bubbles, else → the new bubbles", which requires the new bubbles to be genuinely separate. `AudiosBubble` also has a new design (icon + duration + flat slider + filename) distinct from the existing waveform bubble. So we build five NEW components — **but they reuse the existing shared utilities** (`extractMediaAttachments`, grid-layout helpers, file-list logic, WaveSurfer/duration helpers) to avoid duplication. The existing bubbles remain as the **deprecated** default for `enableMultipleAttachments=false`.

## Design — batchId grouping (both paths)
- Extend `computeMessagesWithDateSeparatorsImpl` (or a new `…batch-groups` util) to set `isFirstInBatch` / `isLastInBatch` per message item (group = consecutive messages with the same `metadata.batchId`; a message with no batchId is its own group of 1).
- In the list template, pass to `<cometchat-message-bubble>`:
  - `hideAvatar = effectiveHideAvatar() || !isFirstInBatch`
  - `hideSenderName = hideSenderName || !isFirstInBatch`
  - `hideStatusInfoView / hideTimestamp / hideReceipts = … || !isLastInBatch`
- Ordering within a batch is guaranteed by send order (Images→Videos→Audios→Files); the list preserves receipt order.

## Design — audio vs voice note
- Composer: when sending a **voice note** (recorder path), set `metadata.audioType = 'voiceNote'`. (Composer follow-up unit.)
- Bubble: in `getBubbleType()`, `type === 'audio' && metadata.audioType === 'voiceNote'` → `voice-note` (→ `VoiceNoteBubble`); else audio → audio bubble.

## Units (Path B — chosen)
- **P2-U1 — Foundations & grouping**: `enableMultipleAttachments` `@Input` (default **true**) on `CometChatMessageList` + `CometChatMessageBubble`; **batchId grouping** in `message-state.ts` (`isFirstInBatch`/`isLastInBatch`) + pass hide-flags (avatar/name on first; status/time/receipt on last); `getBubbleType()` routes to new bubble types when flag true; template `@switch` cases. Tests. (No new bubble bodies yet — cases can point at placeholders/existing until U2–U6 land, or land U1 last.)
- **P2-U2 — `CometChatImagesBubble`** (`cometchat-images-bubble`): reuse `extractMediaAttachments`/grid helpers; caption on last (render `getCaption()`); story + tests.
- **P2-U3 — `CometChatVideosBubble`** (`cometchat-videos-bubble`): reuse grid/video helpers; story + tests.
- **P2-U4 — `CometChatAudiosBubble`** (`cometchat-audios-bubble`): **new design** — audio icon + duration + flat slider + filename (WhatsApp-style); also apply this style to the **composer tray audio tile**; story + tests.
- **P2-U5 — `CometChatVoiceNoteBubble`** (`cometchat-voice-note-bubble`): looks like the current voice note (reuse existing rendering); `audioType` routing; **composer follow-up** — tag voice-note sends with `metadata.audioType='voiceNote'`; story + tests.
- **P2-U6 — `CometChatFilesBubble`** (`cometchat-files-bubble`): reuse file-list logic; caption on last; story + tests.
- **P2-U7 — Wire-up & routing finalize**: message-list passes `enableMultipleAttachments` + batch flags to every bubble; deprecate-annotate the existing bubbles; caption-on-last verified across all five; export new bubbles (public-api).
- **P2-U8 — l10n + theming + docs + sample-app** verify; changelog.

Dependency: **U2–U6 (bubbles)** can run in parallel-ish; **U1** foundations + **U7** wire-up bracket them. Recommend U1 → U2..U6 → U7 → U8, or land U1's routing last so cases have real components.

## Open questions
1. **Decision A vs B** (above).
2. **`audioType` field name/values** — proposed `audioType: 'voiceNote' | 'audio'` (RE saw `isVoiceNote` used loosely; standardize).
3. **`enableMultipleAttachments` default** — brief says **true**; confirm (RE suggested false — brief wins).
4. **Do existing bubbles render `getCaption()`?** — to verify in P2-U4.
5. **VoiceNoteBubble design** — @Pradeep.
