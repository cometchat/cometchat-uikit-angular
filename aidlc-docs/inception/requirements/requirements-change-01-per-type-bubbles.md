# Requirements Change 01 — Per-type multi-attachment bubbles (supersedes single GalleryBubble)

**Date**: 2026-07-01
**Status**: Approved direction (from product brief); supersedes the GalleryBubble parts of `requirements.md` / `application-design/`.
**Trigger**: Product brief — "Major changes in requirements of multi-attachments".

---

## 1. New model (what changes)

The receive side is **no longer** one unified `GalleryBubble`. Instead:

- **Deprecate (do NOT remove)** the existing single-attachment bubbles (`cometchat-image-bubble`, `-video-bubble`, `-audio-bubble`, `-file-bubble`). They remain the **default** renderers when multi-attachment is disabled.
- **Introduce new per-type multi-attachment bubbles**:
  - `ImagesBubble` — grid of the message's images
  - `VideosBubble` — the message's videos
  - `AudiosBubble` — audio icon + duration + flat slider + file name (per the WhatsApp reference; exact design TBD @Pradeep)
  - `VoiceNoteBubble` — **always a separate message** (unchanged from today's voice note)
  - `FilesBubble` — the message's files
- **No single GalleryBubble.** Each attachment **type** renders as its **own message/bubble**.
- **Audio vs. voice note (metadata-driven, 2026-07-01):** both are `MESSAGE_TYPE.AUDIO`; they're distinguished via message **metadata** — e.g. an `audioType` field where `audioType: 'voiceNote'` marks a voice note (else a regular audio file). Audio **files** → `AudiosBubble`; **voice notes** (recorder) → `VoiceNoteBubble` (always a separate message). The **composer tags** voice-note messages with this metadata on send; the **receive-side routing** reads `metadata.audioType` to pick `VoiceNoteBubble` vs `AudiosBubble`. (Also applies to the composer tray tile: an audio-file tile vs a voice-note tile.)

## 2. Send / batching model

A single "send" of N mixed attachments produces **one message per attachment type** (not one mixed message), grouped by a **batch**:

- **Grouping**: partition the staged attachments by type → `images`, `videos`, `audios`, `files`. Each non-empty group becomes **one `MediaMessage`** carrying that group's attachments (rendered by the matching new bubble).
- **Order** (first → last): **Images → Videos → Audios → VoiceNote (always separate) → Files**.
- **`batchId` (IMPORTANT)**: the UI Kit generates a `batchId` per send and stores it in **each message's `metadata`** so the message list can reassemble the batch.
- **Caption**: if present, shown on the **last** bubble of the batch (set on the last message only).
- **Voice notes**: always their own separate message (as today), rendered by `VoiceNoteBubble`.

## 3. Message-list grouping / display rules

Given messages sharing a `batchId`:
- **Avatar + sender name**: shown only above the **first** message of the batch.
- **statusInfoView (time & receipt)**: shown only on the **last** message of the batch.
- **Caption**: on the **last** bubble of the batch.
- Everything else behaves like normal separate messages.

## 4. Feature flag

- New `enableMultipleAttachments` `@Input` on **both** `CometChatMessageComposer` **and** `CometChatMessageList`. **Default: `true`.**
  - **Message list**: `false` → render with the **deprecated single-attachment bubbles**; `true` → new per-type bubbles.
  - **Composer**: `false` → deprecated single-attachment behavior (each file its own message / legacy path); `true` → the staging tray + per-type batched send.

## 5. Versioning
- **No major version release** required.

---

## 6. Impact on already-completed work

### 6.1 Composer (U1–U6, already shipped on the branch) — REQUIRES CHANGES
| Area | Current (shipped) | New requirement | Change |
|---|---|---|---|
| Send (`sendStagedMessage`, U5) | ONE `MediaMessage` with all attachments mixed + caption | One message **per type-group** (images/videos/audios/files) + `batchId` in metadata + caption on **last** | **Rework** the send path |
| batchId | none | generate per send; store in each message `metadata` | **New** |
| `enableMultipleAttachments` | not present | `@Input` on composer, default true; false → legacy | **New input + branch** |
| Tray audio tile (U3) | basic icon + name + type | audio icon + duration + flat slider + file name (WhatsApp-style) | **Visual update** (pending @Pradeep) |
| Staging/upload/service (U2), tile shell (U3), tray (U4) | — | mostly unchanged | **Reuse** |

### 6.2 Message list / bubbles (receive side) — NEW (was deferred as "phase 2")
- 5 new bubbles (`ImagesBubble`, `VideosBubble`, `AudiosBubble`, `VoiceNoteBubble`, `FilesBubble`).
- Message-list batch grouping (avatar/name on first, statusInfo on last, caption on last) via `batchId` in metadata.
- `enableMultipleAttachments` input on the message list; false → deprecated single bubbles.
- Bubble type resolution: route by `enableMultipleAttachments` + message type/attachments to the new bubbles (keep singles as fallback/default).

---

## 7. Revised unit plan (replaces the old GalleryBubble unit)

Composer-side (amend existing work):
- **U5′** — rework `sendStagedMessage`: partition staged tiles by type; generate `batchId`; send one `MediaMessage` per type-group (order Images→Videos→Audios→Files) with `metadata.batchId`; caption on the last; keep voice notes separate; add `enableMultipleAttachments` input + legacy branch.
- **U3′** — audio tile visual (icon + duration + slider + filename) — pending @Pradeep design.

Receive-side (new phase — "phase 2"):
- **P2-U1** — `batchId` read/group utilities + message-list batch assembly (first/last detection, avatar/name on first, statusInfo on last, caption on last).
- **P2-U2** — `ImagesBubble`
- **P2-U3** — `VideosBubble`
- **P2-U4** — `AudiosBubble` (+ `VoiceNoteBubble` if not already covered by the existing audio bubble)
- **P2-U5** — `FilesBubble`
- **P2-U6** — `enableMultipleAttachments` on `CometChatMessageList` + bubble-type routing (new vs deprecated) + l10n/theming/docs.

---

## 8. Open questions (to resolve before building)
1. **Grouping granularity** — confirm: one message **per type** carrying multiple attachments (ImagesBubble = grid of many images), NOT one message per attachment. (Assumed yes.)
2. **`batchId` vs `muid`** — muid is the SDK upload-group id for optimistic reconciliation of a single message. With multiple messages per batch, do we (a) reuse one muid across all, or (b) one muid per message + one shared batchId? (Assume: batchId shared in metadata; muid per message.)
3. **Does the SDK need to know batchId**, or is it purely a UIKit/metadata concern? (Brief says "maintain batchId in uikit, store in metadata" → UIKit-only, SDK-agnostic.)
4. **AudiosBubble / composer audio tile exact design** — @Pradeep.
4b. **Audio-type metadata field** — confirm the exact key/values used to distinguish audio file vs voice note (proposed `audioType: 'voiceNote' | 'audio'`). Composer must set it on send (voice-note path) and receive-side routing reads it.
5. **Ordering when a type is absent** — collapse (skip empty groups); relative order preserved.
6. **enableMultipleAttachments=false on composer** — exact legacy behavior (N separate single messages? one-at-a-time?).
