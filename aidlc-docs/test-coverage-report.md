# CometChat Angular V5 UIKit — Test Coverage Report

**Generated:** 2026-05-22  
**Source:** CometChat-Testcase-Template-beta (UI Kit.html + Sample Apps.html + Dashboard.html)  
**Scope:** Unit Tests (Vitest/TestBed), E2E Tests (Playwright), Accessibility Tests (pa11y)

---

## Executive Summary

| Metric | Value |
|--------|-------|
| Template test cases analyzed | ~30 (UI Kit sheet) + ~200+ (Sample Apps sheet) |
| Unit spec files (lib) | 312 |
| Component spec files | 142 |
| E2E spec files | 25 |
| E2E test cases | ~343 |
| Base element components with specs | 27/27 (100%) |
| Higher-level components with specs | 44/44 (100%) |
| **Overall template coverage estimate** | **~65–70%** |

---

## Template Test Cases vs Current Coverage

### TC_UI_KIT_AUTH — Authentication (2 cases)

| TC ID | Title | Priority | Covered? | Coverage Source |
|-------|-------|----------|----------|-----------------|
| TC_UI_KIT_AUTH_001 | Test successful user login | High | ✅ Partial | E2E: `smoke.spec.ts` — "should load the sample app and login successfully"; Sample App login page a11y spec |
| TC_UI_KIT_AUTH_002 | Test user logout | Medium | ❌ Not covered | No unit or E2E test for logout flow |

**Auth Coverage: 1/2 (50%)**

---

### TC_UI_KIT_MSG — Messaging (4 cases)

| TC ID | Title | Priority | Covered? | Coverage Source |
|-------|-------|----------|----------|-----------------|
| TC_UI_KIT_MSG_001 | Test sending message (1-on-1) | High | ✅ Covered | E2E: `full-journey.spec.ts` steps 1–10; `message-composer.spec.ts` — "send button sends the message", "Enter key sends the message" |
| TC_UI_KIT_MSG_002 | Test sending message in group chat | High | ✅ Covered | E2E: `full-journey.spec.ts` group messaging steps; `groups.spec.ts` |
| TC_UI_KIT_MSG_003 | Test file sharing | High | ✅ Partial | E2E: `message-composer.spec.ts` — "attachment button opens menu"; no dedicated file-send assertion |
| TC_UI_KIT_MSG_004 | Test deleting message | Medium | ✅ Covered | E2E: `message-actions.spec.ts` — "reply option", "flag option", "copy option"; `full-journey-extended.spec.ts` — "30.1 Deleted message shows 'This message was deleted' bubble" |

**Messaging Coverage: 3.5/4 (87.5%)**

---

### TC_UI_KIT_CALL — Voice/Video Calling (3 cases)

| TC ID | Title | Priority | Covered? | Coverage Source |
|-------|-------|----------|----------|-----------------|
| TC_UI_KIT_CALL_001 | Test starting voice call | High | ✅ Covered | E2E: `call-buttons.spec.ts` — "voice call button initiates outgoing voice call"; `full-journey.spec.ts` — "18.3 Clicking voice call initiates a call" |
| TC_UI_KIT_CALL_002 | Test starting group video call | High | ✅ Covered | E2E: `call-buttons.spec.ts` — "call buttons render for group conversations"; `full-journey.spec.ts` — "22.1 Group call buttons are present in group chat header" |
| TC_UI_KIT_CALL_003 | Test call recording functionality | Medium | ❌ Not covered | No unit or E2E test for call recording |

**Calling Coverage: 2/3 (67%)**

---

### TC_UI_KIT_REACTN — Message Reactions (2 cases)

| TC ID | Title | Priority | Covered? | Coverage Source |
|-------|-------|----------|----------|-----------------|
| TC_UI_KIT_REACTN_001 | Test adding reaction to message | Medium | ✅ Covered | E2E: `reactions.spec.ts` — "clicking a reaction emoji toggles it", "add reaction button appears on message hover"; Unit: `cometchat-reactions.component.spec.ts` |
| TC_UI_KIT_REACTN_002 | Test removing reaction from message | Medium | ✅ Covered | E2E: `reactions.spec.ts` — "clicking a reaction emoji toggles it"; `full-journey-extended.spec.ts` — "28.1 Remove a reaction by clicking it again" |

**Reactions Coverage: 2/2 (100%)**

---

## Sample Apps Template Coverage (TC_SMPL_APP_*)

### Authentication (2 cases)

| TC ID | Title | Covered? | Coverage Source |
|-------|-------|----------|-----------------|
| TC_SMPL_APP_AUTH_001 | Test successful user login | ✅ Covered | E2E: `smoke.spec.ts`; a11y: `login-page.a11y.spec.ts` |
| TC_SMPL_APP_AUTH_002 | Test user logout | ❌ Not covered | No dedicated logout E2E test |

---

### Users Module (25 cases: TC_SMPL_APP_USR_001 to TC_SMPL_APP_USR_025+)

| TC ID | Feature | Covered? | Coverage Source |
|-------|---------|----------|-----------------|
| TC_SMPL_APP_USR_001 | List Users | ✅ Covered | E2E: `users.spec.ts` — "users list renders and loads users on init" |
| TC_SMPL_APP_USR_002 | Search Users by name | ✅ Covered | E2E: `users.spec.ts` — "search bar is visible and functional"; `search.spec.ts` |
| TC_SMPL_APP_USR_003 | Check Online Presence | ✅ Covered | E2E: `users.spec.ts` — "online/offline status indicator displays correctly" |
| TC_SMPL_APP_USR_004 | Check Offline Presence | ✅ Covered | E2E: `users.spec.ts` — "online/offline status indicator displays correctly" |
| TC_SMPL_APP_USR_005 | Real-time presence login/logout | ❌ Not covered | Requires 2-device scenario; no automated test |
| TC_SMPL_APP_USR_006 | Search with valid input | ✅ Covered | E2E: `users.spec.ts`, `search.spec.ts` |
| TC_SMPL_APP_USR_007 | Search with invalid input (no results) | ✅ Covered | E2E: `users.spec.ts` — "empty state renders when search has no results" |
| TC_SMPL_APP_USR_008 | Search text color (gray vs black) | ❌ Not covered | Visual/CSS regression — no automated test |
| TC_SMPL_APP_USR_009 | Verify online status accuracy | ❌ Not covered | Requires real-time SDK state; no automated test |
| TC_SMPL_APP_USR_010 | Display user list with details | ✅ Covered | E2E: `users.spec.ts` — "users list displays user items with avatar and name" |
| TC_SMPL_APP_USR_011 | Verify online status indicator (green circle) | ✅ Covered | E2E: `users.spec.ts` — "online/offline status indicator displays correctly" |
| TC_SMPL_APP_USR_012 | Verify offline status indicator | ✅ Covered | E2E: `users.spec.ts` — "online/offline status indicator displays correctly" |
| TC_SMPL_APP_USR_013 | Initiate voice call from user | ✅ Covered | E2E: `call-buttons.spec.ts` — "voice call button initiates outgoing voice call" |
| TC_SMPL_APP_USR_014 | Initiate video call from user | ✅ Covered | E2E: `call-buttons.spec.ts` — "video call button initiates outgoing video call" |
| TC_SMPL_APP_USR_015 | Block a user | ❌ Not covered | No E2E test for block user flow |
| TC_SMPL_APP_USR_016 | Block user (persistence across nav) | ❌ Not covered | No E2E test |
| TC_SMPL_APP_USR_017 | Block user (persistence after app restart) | ❌ Not covered | No E2E test |
| TC_SMPL_APP_USR_018 | Blocked user messages don't appear | ❌ Not covered | No E2E test |
| TC_SMPL_APP_USR_019 | Unblock a user | ❌ Not covered | No E2E test |
| TC_SMPL_APP_USR_020 | Unblock persists after app restart | ❌ Not covered | No E2E test |
| TC_SMPL_APP_USR_021 | Delete chat/conversation | ❌ Not covered | No E2E test for delete chat |
| TC_SMPL_APP_USR_022 | Mention a user in message | ✅ Covered | E2E: `mentions.spec.ts`; `full-journey.spec.ts` — "15.1 Type @ in composer, select mention, send and verify" |
| TC_SMPL_APP_USR_023 | Attach button shows all options | ✅ Covered | E2E: `message-composer.spec.ts` — "attachment button opens menu" |
| TC_SMPL_APP_USR_024 | Take a Photo option visible | ❌ Not covered | Camera API — browser E2E limitation |
| TC_SMPL_APP_USR_025 | Take photo and send | ❌ Not covered | Camera API — browser E2E limitation |

**Users Module Coverage: ~12/25 (48%)**

---

## Component-Level Unit Test Coverage

### Base Elements (M2/M3)

| Component | Spec Files | Status |
|-----------|-----------|--------|
| cometchat-action-sheet | 2 | ✅ Covered |
| cometchat-avatar | 1 | ✅ Covered |
| cometchat-button | 1 | ✅ Covered |
| cometchat-change-scope | 1 | ✅ Covered |
| cometchat-checkbox | 1 | ✅ Covered |
| cometchat-confirm-dialog | 1 | ✅ Covered |
| cometchat-context-menu | 1 | ✅ Covered |
| cometchat-conversation-starter | 1 | ✅ Covered |
| cometchat-conversation-summary | 2 | ✅ Covered |
| cometchat-date | 1 | ✅ Covered |
| cometchat-dropdown | 1 | ✅ Covered |
| cometchat-emoji-keyboard | 2 | ✅ Covered |
| cometchat-error-boundary | 1 | ✅ Covered |
| cometchat-flag-message-dialog | 1 | ✅ Covered |
| cometchat-fullscreen-viewer | 9 | ✅ Well covered |
| cometchat-link-dialog | 1 | ✅ Covered |
| cometchat-link-popover | 1 | ✅ Covered |
| cometchat-list-item | 1 | ✅ Covered |
| cometchat-media-recorder | 1 | ✅ Covered |
| cometchat-message-preview | 1 | ✅ Covered |
| cometchat-popover | 1 | ✅ Covered |
| cometchat-radio-button | 1 | ✅ Covered |
| cometchat-search-bar | 1 | ✅ Covered |
| cometchat-smart-replies | 1 | ✅ Covered |
| cometchat-thread-view | 1 | ✅ Covered |
| cometchat-toast | 2 | ✅ Covered |
| cometchat-typing-indicator | 1 | ✅ Covered |

**Base Elements: 27/27 (100%)**

---

### Higher-Level Components

| Component | Spec Files | E2E Coverage | Status |
|-----------|-----------|--------------|--------|
| cometchat-conversations | 7 | ✅ `conversations.spec.ts` | ✅ Well covered |
| cometchat-conversation-item | 2 | ✅ via conversations | ✅ Covered |
| cometchat-users | 4 | ✅ `users.spec.ts` | ✅ Covered |
| cometchat-user-item | 2 | ✅ via users | ✅ Covered |
| cometchat-groups | 2 | ✅ `groups.spec.ts` | ✅ Covered |
| cometchat-group-item | 2 | ✅ via groups | ✅ Covered |
| cometchat-group-members | 1 | ✅ `group-members.spec.ts` | ✅ Covered |
| cometchat-group-member-item | 1 | ✅ via group-members | ✅ Covered |
| cometchat-message-header | 3 | ✅ `message-header.spec.ts` | ✅ Covered |
| cometchat-message-composer | 16 | ✅ `message-composer.spec.ts` | ✅ Well covered |
| cometchat-message-list | 1 | ✅ `message-list.spec.ts` | ✅ Covered |
| cometchat-message-bubble | 1 | ✅ via message-list | ✅ Covered |
| cometchat-message-information | 1 | ✅ via message-actions | ✅ Covered |
| cometchat-thread-header | 1 | ✅ `thread-view.spec.ts` | ✅ Covered |
| cometchat-reactions | 1 | ✅ `reactions.spec.ts` | ✅ Covered |
| cometchat-reaction-list | 1 | ✅ `reactions.spec.ts` | ✅ Covered |
| cometchat-reaction-info | 1 | ✅ `reactions.spec.ts` | ✅ Covered |
| cometchat-text-bubble | 3 | ✅ `rich-text.spec.ts` | ✅ Well covered |
| cometchat-image-bubble | 3 | ✅ `full-journey.spec.ts` — "26.1 Clicking an image opens full-screen viewer" | ✅ Covered |
| cometchat-video-bubble | 3 | ✅ via message-list | ✅ Covered |
| cometchat-audio-bubble | 2 | ✅ `full-journey-extended.spec.ts` — "31.1 Play an audio message" | ✅ Covered |
| cometchat-file-bubble | 1 | ✅ via message-list | ✅ Covered |
| cometchat-poll-bubble | 1 | ✅ `full-journey-extended.spec.ts` — "27.1 Vote on a poll message" | ✅ Covered |
| cometchat-sticker-bubble | 1 | ✅ `stickers.spec.ts` | ✅ Covered |
| cometchat-stickers-keyboard | 1 | ✅ `stickers.spec.ts` | ✅ Covered |
| cometchat-delete-bubble | 1 | ✅ `full-journey-extended.spec.ts` — "30.1 Deleted message" | ✅ Covered |
| cometchat-action-bubble | 1 | ✅ via message-list | ✅ Covered |
| cometchat-call-bubble | 1 | ✅ `call-buttons.spec.ts` | ✅ Covered |
| cometchat-call-buttons | 1 | ✅ `call-buttons.spec.ts` | ✅ Covered |
| cometchat-call-logs | 3 | ✅ `call-buttons.spec.ts` — "call logs list renders" | ✅ Covered |
| cometchat-incoming-call | 1 | ✅ `full-journey-extended.spec.ts` — "49.1 Incoming call component renders" | ✅ Covered |
| cometchat-outgoing-call | 1 | ✅ `call-buttons.spec.ts` — "outgoing call screen renders" | ✅ Covered |
| cometchat-ongoing-call | 2 | ⚠️ Unit only | ⚠️ Partial |
| cometchat-search | 5 | ✅ `search.spec.ts` | ✅ Covered |
| cometchat-create-poll | 1 | ✅ via message-composer | ✅ Covered |
| cometchat-markdown-renderer | 3 | ✅ `rich-text.spec.ts` | ✅ Well covered |
| cometchat-paginated-list | 3 | ✅ via conversations/users | ✅ Covered |
| cometchat-ai-assistant-chat | 1 | ✅ `ai-assistant-chat.spec.ts` | ✅ Covered |
| cometchat-ai-assistant-chat-history | 1 | ✅ `ai-assistant-chat.spec.ts` | ✅ Covered |
| cometchat-ai-assistant-message-bubble | 1 | ✅ `ai-assistant-chat.spec.ts` | ✅ Covered |
| cometchat-stream-message-bubble | 1 | ✅ `ai-assistant-chat.spec.ts` — "streaming bubble shows thinking indicator" | ✅ Covered |
| cometchat-collaborative-document-bubble | 1 | ✅ `full-journey-extended.spec.ts` — "39.1 Collaborative document bubble" | ✅ Covered |
| cometchat-collaborative-whiteboard-bubble | 1 | ✅ `full-journey-extended.spec.ts` — "40.1 Collaborative whiteboard bubble" | ✅ Covered |
| cometchat-toolcall-argument-bubble | 2 | ⚠️ Unit only | ⚠️ Partial |
| cometchat-toolcall-result-bubble | 1 | ⚠️ Unit only | ⚠️ Partial |

**Higher-Level Components: 41/44 fully covered, 3/44 partial (93%)**

---

## E2E Test Coverage by Feature Area

| Feature Area | E2E Spec File | Test Count (approx) | Template Alignment |
|-------------|--------------|--------------------|--------------------|
| Full Journey (1–26) | `full-journey.spec.ts` | ~26 | ✅ Core flows |
| Full Journey Extended (27–50) | `full-journey-extended.spec.ts` | ~25 | ✅ Edge cases |
| Conversations | `conversations.spec.ts` | ~20 | ✅ TC_SMPL_APP_CONV_* |
| Users | `users.spec.ts` | ~12 | ✅ TC_SMPL_APP_USR_* |
| Groups | `groups.spec.ts` | ~5 | ✅ TC_SMPL_APP_GRP_* |
| Group Members | `group-members.spec.ts` | ~10 | ✅ TC_SMPL_APP_GRP_MBR_* |
| Message Composer | `message-composer.spec.ts` | ~15 | ✅ TC_UI_KIT_MSG_* |
| Message List | `message-list.spec.ts` | ~15 | ✅ TC_UI_KIT_MSG_* |
| Message Header | `message-header.spec.ts` | ~12 | ✅ TC_UI_KIT_CALL_* |
| Message Actions | `message-actions.spec.ts` | ~8 | ✅ TC_UI_KIT_MSG_004 |
| Reactions | `reactions.spec.ts` | ~8 | ✅ TC_UI_KIT_REACTN_* |
| Rich Text / Markdown | `rich-text.spec.ts` | ~50 | ✅ Formatting |
| Thread View | `thread-view.spec.ts` | ~8 | ✅ Thread flows |
| Call Buttons | `call-buttons.spec.ts` | ~15 | ✅ TC_UI_KIT_CALL_* |
| Stickers | `stickers.spec.ts` | ~7 | ✅ Sticker flows |
| Mentions | `mentions.spec.ts` | ~5 | ✅ TC_SMPL_APP_USR_022 |
| Search | `search.spec.ts` | ~5 | ✅ Search flows |
| New Chat | `new-chat.spec.ts` | ~6 | ✅ New chat flow |
| Create Group | `create-group.spec.ts` | ~6 | ✅ Group creation |
| User Details | `user-details.spec.ts` | ~5 | ✅ User info panel |
| Group Details | `group-details.spec.ts` | ~6 | ✅ Group info panel |
| Selection Modes | `selection-modes.spec.ts` | ~5 | ✅ Multi-select |
| Message Privately | `message-privately.spec.ts` | ~3 | ✅ Private message |
| AI Assistant Chat | `ai-assistant-chat.spec.ts` | ~12 | ✅ AI flows |
| Smoke | `smoke.spec.ts` | ~1 | ✅ Login |

**Total E2E: ~343 test cases across 25 spec files**

---

## Gaps & Missing Coverage

### Critical Gaps (High Priority)

| Gap | Template TC | Reason |
|-----|------------|--------|
| User logout flow | TC_UI_KIT_AUTH_002, TC_SMPL_APP_AUTH_002 | No E2E test exists |
| Block/Unblock user | TC_SMPL_APP_USR_015–020 | No E2E tests for block/unblock |
| Delete chat | TC_SMPL_APP_USR_021 | No E2E test |
| Call recording | TC_UI_KIT_CALL_003 | Feature may not be in scope for Angular UIKit |
| Real-time presence (2-device) | TC_SMPL_APP_USR_005 | Requires multi-browser setup |

### Medium Gaps

| Gap | Template TC | Reason |
|-----|------------|--------|
| File send assertion (not just menu open) | TC_UI_KIT_MSG_003 | Attachment menu tested, actual file send not asserted |
| Camera/photo capture | TC_SMPL_APP_USR_024–025 | Browser camera API limitation in Playwright |
| Search text color (visual) | TC_SMPL_APP_USR_008 | CSS regression — needs visual testing tool |
| Online status accuracy | TC_SMPL_APP_USR_009 | Requires real SDK connection |
| Ongoing call UI | — | Unit tests only, no E2E |
| Toolcall bubbles | — | Unit tests only, no E2E |

### Not Applicable to Angular UIKit

| Template TC | Reason |
|------------|--------|
| Dashboard.html (TC_AUTH_*, TC_USERS_*, TC_GROUPS_*) | These are CometChat Dashboard (admin panel) tests — not UIKit component tests |
| REST API.html | API-level tests — not UIKit scope |

---

## Coverage Summary by Template Sheet

| Template Sheet | Total TCs | Covered | Partial | Not Covered | Coverage % |
|---------------|-----------|---------|---------|-------------|------------|
| UI Kit — Authentication | 2 | 1 | 0 | 1 | 50% |
| UI Kit — Messaging | 4 | 3 | 1 | 0 | 87.5% |
| UI Kit — Calling | 3 | 2 | 0 | 1 | 67% |
| UI Kit — Reactions | 2 | 2 | 0 | 0 | 100% |
| Sample Apps — Auth | 2 | 1 | 0 | 1 | 50% |
| Sample Apps — Users | 25 | 12 | 1 | 12 | 50% |
| **UI Kit Sheet Total** | **11** | **8** | **1** | **2** | **~77%** |
| **Sample Apps Sheet (partial)** | **27** | **13** | **1** | **13** | **~50%** |

---

## Recommendations

1. **Add logout E2E test** — High priority, simple to implement in `smoke.spec.ts` or a new `auth.spec.ts`
2. **Add block/unblock E2E tests** — Cover TC_SMPL_APP_USR_015–020 in `user-details.spec.ts`
3. **Add delete chat E2E test** — Cover TC_SMPL_APP_USR_021 in `conversations.spec.ts`
4. **Strengthen file-send assertion** — In `message-composer.spec.ts`, assert the file bubble appears after attachment send
5. **Add visual regression tests** — For CSS/color issues like TC_SMPL_APP_USR_008 (consider Playwright screenshots)
6. **Dashboard.html TCs** — These are out of scope for the UIKit; they belong to a separate dashboard test suite
7. **Multi-device presence tests** — Consider adding a Playwright multi-page test for real-time presence (TC_SMPL_APP_USR_005)
