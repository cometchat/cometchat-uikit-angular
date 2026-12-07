# Changelog

All notable changes to `@cometchat/chat-uikit-angular` are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

A pull request into `master-v5` must have a `## [x.y.z]` entry for the version in
`projects/cometchat-uikit/package.json` (checked by `scripts/ci/check-versions.mjs --changelog`).
Add changes under **Unreleased** as they merge, and move them under the version heading when
cutting the release.

## [Unreleased]

## [5.5.0]

### Added

- Calls SDK ringing for 1:1 calls. 1:1 calls placed from `cometchat-call-buttons`, `cometchat-message-header`
  and `cometchat-call-logs`, and those received in `cometchat-incoming-call`, now ring, connect and end through
  the Calls SDK instead of the Chat SDK. Calls from apps still on legacy ringing are answered and declined as
  before. Group calls still start with a meeting message.
- `cometchat-call-host`. Put it once in the app's root, next to the router outlet. It draws the outgoing and
  ongoing call screens, so a call carries on when the user leaves the chat it was placed from.
- A "Ringing..." status on the outgoing call screen, shown once the other person's device starts ringing.
- Ringing sync across browser tabs. When a call is answered or declined in one tab, it stops ringing in the
  user's other tabs (within about 3 seconds in browsers without `BroadcastChannel`).
- Busy handling. A 1:1 call that arrives while the user is already in or ringing for a call is answered busy,
  and is not shown.
- Ring timeouts. The caller rings for 45 seconds before the call ends as unanswered, and the callee rings for up
  to 60 seconds.
- A `CALL_NOT_PLACED` error, reported to `onError` when placing a call doesn't finish within 15 seconds.
- An optional `receiver` argument for `CallLogsService.initiateCall`, so the outgoing call screen shows the
  user's name and avatar.

### Changed

- **Breaking:** the minimum peer dependencies are now Calls SDK JavaScript `^5.1.1` (was `^5.0.3`) and Chat SDK
  JavaScript `^4.2.1` (was `^4.2.0`). With an older Calls SDK, placing a 1:1 call fails with
  `CALLS_SDK_UNAVAILABLE`, and there is no fallback to Chat SDK calling. **Upgrade both SDKs before upgrading
  the UI Kit.**
- **Breaking:** 1:1 calls ring through the Calls SDK. Apps still on legacy ringing (older UI Kit versions, or
  mobile apps not on Calls SDK 5.1 with Push Notifications SDK 2.0) keep ringing after a caller on this version
  cancels. Move custom calling code built on the Chat SDK calling flow to the Calls SDK ringing flow.
- **Breaking:** for a call on the ringing flow, the incoming call card's `onAccept` receives a call whose session
  is already prepared. Join it with `CometChatCalls.getActiveSession()?.join(container)` instead of calling
  `CometChat.acceptCall`. A call from an app still on legacy ringing is still accepted with
  `CometChat.acceptCall`.
- **Breaking:** for a call on the ringing flow, a custom `onDecline` only stops ringing. The caller sees the call
  as unanswered.
- Call events: calls placed from `cometchat-call-logs` publish `ccOutgoingCall` instead of
  `ccMessageSent`, and `ccCallRejected` when cancelled. `ccCallEnded` carries the call instead of `null`.
- The UI Kit no longer logs in to the Calls SDK. Calls SDK 5.1 uses the Chat SDK's logged-in user, read from the
  storage mode set in `UIKitSettings`.
- `CometChatUIKit.logout()` cancels or leaves a 1:1 call on the ringing flow, or leaves a group call or meeting
  (waiting at most 3 seconds), then logs out of the Calls SDK.
- Call settings: your settings now apply on top of the UI Kit's defaults on every call screen, including group
  calls and meetings. Set only what you want to change. If a component has no settings,
  `GlobalConfig.callSettingsBuilder` is used, for an answered call too. When the kit knows whether a call is
  voice or video, that wins over a `sessionType` in your settings. A 1:1 call's settings are fixed when the
  call is placed or starts ringing.
- While **Connect legacy ringing** is off in the dashboard (the default), the other side's call screen updates
  within a few seconds, and the call's message in the chat can take up to about 25 seconds.
- Accepting a call whose caller has just cancelled reports `CALL_NOT_RINGING` to the incoming call card's
  `onError` and `error` output, instead of joining.
- Without a `cometchat-call-host`, destroying the last call buttons that draw a call's screens cancels a ringing
  call, instead of leaving the other person's device ringing, and leaves an answered one.

### Fixed

- `cometchat-call-logs` threw when its call settings were a plain `SessionSettings` object, as the docs show.
- The conversation preview of the person called said "Call Canceled", "Call Unanswered" or "Call Busy" for a
  call they missed. It now says "Missed Call", as their call bubble does.
- In an open chat, a message the user had just sent could stay on "sent" after it was delivered or read, while
  the conversation list was on screen too, until something else redrew the bubble. Present in 5.4.0.
- With offline on, a call's messages appeared below messages not sent yet.

## [5.4.0]

_Not yet released; the date is set when it is tagged._ Full notes:
[`docs/release-notes/5.4.0-rtl.md`](docs/release-notes/5.4.0-rtl.md).

### Added

- Right-to-left (RTL) layout support. `UIKitSettingsBuilder.setLayoutDirection('auto' | 'ltr' | 'rtl')`
  (default `'auto'`: follow the app), `CometChatUIKit.setLayoutDirection()`, and a `layoutDirection`
  input on every composite component. Base elements (avatar, button, popover, list item…) and the two
  search result lists have no input; they follow the component they sit in. With `'auto'` and nothing set, the kit writes no `dir` on its
  components; a `dir` the app writes or binds on a kit element is kept. Docs:
  `docs/customization/right-to-left.mdx`.
- `CometChatLocalize.getDirection(language?)`: `'rtl'` for languages written in a right-to-left
  script (Arabic, Hebrew, Persian, Urdu, Pashto, Sindhi, Sorani Kurdish, Uyghur, Yiddish, Dhivehi…).
  With no argument it uses the language the kit's strings are shown in.
- Arabic (`ar`) translations for the kit and the sample app.
- Counts use the language's plural forms where its translation has them. Arabic reads "عضوان",
  "١١ عضوًا", "ردّان" and "منذ دقيقتين" for the member count in the message header and the Groups list,
  thread reply counts and last seen. English and the other languages read as before.
  New translation keys, each with a `_zero`, `_one`, `_two`, `_few`, `_many` and `_other` form
  (`Intl.PluralRules` categories; a missing form falls back to `_other`), with `{{count}}` for the number:
  `member_count`, `thread_reply_count`, `thread_view_reply_count`, `last_seen_minutes_ago` and
  `last_seen_hours_ago`. Only Arabic ships them; an app adds them for its own languages with
  `CometChatLocalize.addTranslation`. An app that changed an old count word with `addTranslation`
  (`group_member(s)`, `message_header_member(s)`, `thread_reply` / `thread_replies`,
  `message_header_minute(s)_ago`, `message_header_hour(s)_ago`) and not the new key keeps its word.
- `RelativeTimeConfig` adds optional `minutesPlural` and `hoursPlural` (forms by plural category, with `%d`).
- `--cometchat-popover-content-box-shadow` (default `none`). The composer's emoji popover uses it, so
  the keyboard's shadow is no longer clipped by the popover's scrolling box.

### Changed

These are visible in left-to-right apps too, with nothing set:

- Conversation rows: a group's sender-name prefix ("George Alan:") takes at most half the row and
  ends in "…" instead of pushing the message out.
- Popover: placed above or below its trigger, it gets a `max-height` that fits the room on that side;
  placed to its left or right, it is kept 10px inside the viewport.
- Context menu: a menu placed beside its trigger is kept inside the window vertically.
- Emoji keyboard: 320px wide (was 300px), with a light border, a softer two-layer shadow,
  `box-sizing: border-box` and a 4px emoji gap (was 8px). The composer's placeholder while it loads
  has the same size, so the popover no longer grows when the keyboard appears.
- Message list: the list is a size container (`container: cometchat-message-list / inline-size`), which
  changes how the files bubble is sized in lists narrower than 560px: there a batch is 240px wide, or the
  app's `--cometchat-multi-attachment-width` when that is smaller.
- List-item subtitles and search message rows end in "…" when cut.
- Text bubbles and text fields use `unicode-bidi: plaintext`, and message text, previews, names and the
  kit's labels carry their own `dir` (`dir="auto"`, or the direction of their text or of the UI
  language). A preview with no letters ("123 + 456 = 579") reads left to right. In an all-English app
  this changes no visible order, but DOM snapshot tests may change.
- `CometChatLocalize.init()` writes `data-cometchat-language-direction` on `<body>` (once the body exists,
  when called before it); it never writes `dir`.
- `CometChatLocalize.getDateLocaleLanguage()` returns `'ar-u-nu-arab'` when the language is `'ar'`, so the
  kit's Arabic dates and counts use Arabic-Indic digits. A regional tag (`'ar-EG'`) is returned as it is.

- Conversation item: the template renders `senderName` and the colon itself; `senderNamePrefix` still
  returns `'Name:'` for templates that bind it.
- Search messages list: `getMessageSubtitleHtml(message, withSender = true)` gains an optional
  `withSender` argument, and the template renders the sender prefix through
  `getSubtitleSenderPrefix(message)`. An app template that binds the one-argument form gets the same
  result as before.
- `<cometchat-notification-badge>` writes its count and aria-label in the UI language's digits
  ("٩٩+"), and shows a new `max` straight away.

### Fixed

- Call-log subtitle icons: missed and incoming calls showed each other's icon.
- A code block in a sent message reads left to right even when its first line starts in Arabic.
- The audio bubble's "+N" reads "+3" in right-to-left layouts.
- Sample app: a group with no member count shows "Members", not "NaN Members".

## [5.3.0]

_Not yet released; the date is set when it is tagged._ Full notes:
[`docs/release-notes/5.3.0-offline.md`](docs/release-notes/5.3.0-offline.md).

### Added

- Offline support, off by default. Turn it on with `UIKitSettingsBuilder.setOfflineConfig({ enabled: true })`
  (or `chatSDK.offline` in `initFromSettings`). It needs Chat SDK JavaScript 4.3.1 or later; the peer
  dependency stays `^4.2.0`, and with an older SDK (4.3.0 included) offline stays off. With it on, chats and lists the user
  has opened show from the device first, messages sent offline wait with **Not sent yet** and go out on
  reconnect, unsent messages offer Retry and Delete, media saved on the device plays offline, and a list
  with nothing saved shows **Connect to load …** (or **Connect to search** for a keyword search) and loads
  by itself on reconnect.
- `UIKitSettings.offlineConfig` and the `CometChatOfflineConfig` type.
- `CometChatMessageEvents.ccMessageSendStateChanged` and `ccOfflineCacheReset` (never emitted with offline
  off).
- `hideOfflineNotices` input on `cometchat-message-list` and `cometchat-conversations`.
- `ConnectionStateService.connects$`, every connect the SDK reports. The message list reloads a chat that
  could not load on this, since a drop the SDK never reports leaves the connection state unchanged. The
  service also takes the browser's `online`/`offline` events as a backstop.
- `CometChatUIKitConstants.MessageOption.retryMessage` and `.discardMessage`.
- Offline strings in all 19 locales, and CSS variables for the offline states.
- Angular 22 support: the `@angular/common` and `@angular/core` peer range is now `>=18.0.0 <23.0.0`.

### Changed

These apply with offline off too.

- `CometChatUIKit.sendTextMessage`, `sendMediaMessage` and `sendCustomMessage` merge `metadata.error` into
  the message's existing metadata on failure instead of replacing it, so your own metadata keys stay.
- Message rows, the row menu, conversation rows, notices, the list footer, the composer input, tray tiles
  and the empty and error views gain `data-testid` and `data-cc-*` attributes for test automation. They are
  DOM additions only, but DOM snapshot tests may change.
- Chat SDK JavaScript 4.3 adds about 0.54 MB to an app's initial bundle and this kit about 0.12 MB, with
  offline on or off.
- With offline on, `CometChatUIKit.send*` promises still open when the session ends (logout or user switch)
  or the offline cache resets reject once with `ERROR_OFFLINE_MESSAGE_DISCARDED`. Add a `.catch` if you
  await them.

### Fixed

- An open chat could stop receiving new, edited and deleted messages and reactions until it was reopened.
  The message list registered two SDK listeners whose names could collide in the same millisecond, and the
  second replaced the first. Two message lists (a chat and its thread panel) created in the same millisecond
  could also share listener names, so closing one removed the other's listeners; names are now unique per
  list. Present in 5.2.3.
- `placeholderText` on the composer shows as plain text instead of a blank input.
- After a conversation is pinned or unpinned on one device, the row on the user's other devices keeps its
  name, avatar, last message and unread count, instead of turning blank ("Click to start conversation" with
  offline support off). Only the pin state and the row's place in the pinned-first order change.
- A failed composer send shows the error mark instead of the clock.
- The server copy of your own message replaces the local one and keeps its thread-subscribed flag and quote.
- A `messagesRequestBuilder` you pass in is no longer changed by the kit.
- The conversation list's reconnect refresh keeps the fetched copy of a row instead of the stale one,
  unless a live update reached the row while the refresh was in flight: a preview or unread count that
  arrived meanwhile is no longer overwritten by the older fetched copy.
- Opening a chat with unread messages (offline support off) leaves older messages reachable when the
  unread pivot cannot be determined, instead of ending paging at the first page.
- A reaction that fails to be added or removed rolls the row back to the count it really had. The
  optimistic update now edits copies, so a failed request no longer restores its own edit.

## [5.2.3]

_Not yet released; the date is set when it is tagged._

### Security

- The markdown renderer no longer lets crafted message text inject HTML (XSS). It now renders
  only safe URLs: links use `http:`, `https:`, `mailto:` or `tel:` (others, such as `ftp:`,
  link to `#`), and images use `http:` or `https:` (a `data:` image renders with no source).

### Fixed

- A message that fails to send stays in the list with the error tick instead of looking sent.
- A message sent while a new chat is still loading now appears in that chat.
- When a page of older or newer messages fails to load (for example, the connection drops while
  scrolling), the messages already shown stay, instead of the whole chat turning into
  "Something went wrong". To retry, scroll a little away from that end of the list and back
  again; `errorCallback` still reports the failure.
- Conversations, users, groups and group members refresh after a reconnect even when the
  disconnect and the reconnect arrive together (a laptop waking, a throttled tab). The users,
  groups and group members refresh keeps the app's request builder and the active search,
  instead of showing the unfiltered list, and a refresh that finishes after a search or a
  switch to another group no longer replaces that list.
- Search honours `messageSentAtDateTimeFormat` and follows later changes to `searchIn`,
  `searchFilters`, `uid` and `guid`. A slow earlier search no longer replaces the results of a
  newer one, so switching chats mid-search shows the new chat's results.
- Older messages keep loading in a chat opened while the previous chat was still loading a page
  of history; that page used to stop it.
- Popovers re-position when their content resizes, so the emoji keyboard opens above the
  composer instead of hanging below it.
- The message header shows "Offline" for a user who has never signed in.
- Fourteen theme variables that components referenced but no theme defined now resolve, so
  popup shadows on the attachment menu and the emoji, sticker and mention panels appear.
- Copy on an AI agent's reply, and on captioned media, copies the text and shows the toast.
- An AI agent's reply numbered `1)`, `2)` … renders as a numbered list, as one numbered `1.`
  does, instead of running together as one paragraph.
- The message list no longer shows "Something went wrong" over loaded messages when two loads
  of older messages overlap.
- The message list stops its deferred scroll work once it is destroyed.
- The markdown formatter no longer re-reads HTML tags as markdown, keeps `_` and `*` inside
  URLs (`[text](url)` links and bare URLs) intact, and no longer reads `_` inside a word as
  italic, so `snake_case_name` stays as typed.
- `HtmlSanitizerService` returns the same output when run twice on whitespace-only input.
- A layout-mode announcement no longer clears later screen-reader announcements.
- Null or undefined inputs no longer crash the context menu, search bar, message bubble,
  paginated list or message information components.
- Names and other user text containing `$&`, `$'` or `$$` are shown literally in localized
  strings, including the typing indicator's and the mention announcements' screen-reader text,
  instead of being garbled; a name that itself reads like a placeholder (`{name2}`, `{total}`)
  is no longer filled in a second time.
- The calendar date pipe no longer throws for an invalid date, and date patterns take the
  weekday from the target time zone.
- `reconnected$` fires only on a real reconnect, not on the first connection at startup.

### Known issues

- A message that arrives in real time is sometimes not shown in a chat that is already open,
  although the Chats list previews it. Reopening the chat shows it.
- After logging out and back in without reloading the page, real-time updates sometimes stop:
  new messages reach neither the open chat nor the Chats list until the page is reloaded.

### Changed

- Peer dependency ranges. `@angular/core` and `@angular/common` now require **Angular 18 or
  later** (`>=18.0.0 <22.0.0`). The message composer and search use `@defer`, which compiles to
  an Angular 18 runtime call, so an Angular 17 app built but showed a blank page at startup
  (already so in 5.2.2); the range now says so, and CI starts the built app to check it.
- `dompurify` now requires **3.4.17 or later** (`^3.4.17`, was `^3.0.0`) for its security fixes.
  An app that pins an older dompurify gets an npm peer conflict on upgrade; update dompurify.
- The package ships `LICENSE.md`, and its `license` field points to it.
- `CometChatMarkdownParser` HTML-escapes table header and cell text in the tree it returns. Code
  that renders that tree itself should not escape that text again, or it shows `&lt;` and the
  like.
- The notification feed uses the theme's font tokens (`--cometchat-font-body-regular` for the
  feed, body-medium for filter chips).
- Fonts in seven newer stylesheets use the `--cometchat-font-*` tokens; six sizes or weights
  move to the nearest token (600 → 500 weight, 13px → 14px, 11px → 12px).

## [5.2.2] - 2026-09-30

Earlier releases are listed on the
[GitHub releases page](https://github.com/cometchat/cometchat-uikit-angular/releases).
