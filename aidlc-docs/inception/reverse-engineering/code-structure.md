# Code Structure (Scoped)

## Build System
- **Type**: npm + Angular CLI (`angular.json`), library built with ng-packagr.
- **Tests**: vitest (unit + property specs `*.property.spec.ts`), Playwright (`e2e/`).
- **Lint/format**: ESLint (`eslint.config.mjs`), Prettier.
- **Package**: `uikit-angular` workspace; library package name `@cometchat/chat-uikit-angular` (v5.0.3 in `package.json`).

## Key Modules — Message Composer
Folder: `projects/cometchat-uikit/src/lib/components/cometchat-message-composer/`
- `cometchat-message-composer.component.ts` — main component (signals, @Inputs/@Outputs, computeds).
- `cometchat-message-composer.component.html` / `.css` — template + styles.
- `cometchat-message-composer.types.ts` — `AttachmentFile` and related types.
- `cometchat-message-composer.send-utils.ts` — message construction + send; pending-message patching (local `getAttachments()` for optimistic preview).
- `cometchat-message-composer.voice-utils.ts` — voice recording (start/complete/cancel/error); sends standalone audio `MediaMessage`.
- `cometchat-message-composer.file-utils.ts` — file selection/validation.
- `cometchat-message-composer.attachment-handlers.ts` — attachment add/remove handling.
- `cometchat-message-composer.drag-utils.ts` — drag/drop.
- `cometchat-message-composer.popover-utils.ts` — `contentToDisplay` popover state (attachments/emoji/voice/stickers/ai/none).
- Other helpers: `edit-mode.ts`, `reply-edit-utils.ts`, `mention-*`, `toolbar-*`, `keyboard-handler.ts`, `focus-utils.ts`, `event-handlers.ts`, `subscriptions.ts`, `lifecycle-utils.ts`, `formatter-utils.ts`.
- `index.ts` — barrel export.
- Specs: `*.spec.ts`, many `*.property.spec.ts` (property-based tests already in use, e.g. `file-size-validation.property.spec.ts`).
- (Ignore `cometchat-message-composer.component.ts.backup`.)

## Key Modules — Message Bubbles
Folder: `projects/cometchat-uikit/src/lib/components/`
- `cometchat-message-bubble/cometchat-message-bubble.component.ts` — type resolution + template branching.
- `cometchat-image-bubble/`, `cometchat-video-bubble/`, `cometchat-audio-bubble/`, `cometchat-file-bubble/`, `cometchat-sticker-bubble/`.
- `cometchat-full-screen-viewer/` — `CometChatFullScreenViewerComponent` (existing pager for images).

## Theming / Styles
- Global tokens: `projects/cometchat-uikit/src/lib/styles/css-variables.css` (e.g. `--cometchat-spacing-*`, `--cometchat-radius-*`, `--cometchat-font-*`, color tokens `--cometchat-background-color-0x`, `--cometchat-border-color-*`, `--cometchat-primary-color`).
- Component CSS uses BEM + per-component override variables with fallbacks, e.g. `var(--cometchat-message-composer-background, var(--cometchat-background-color-01))`.

## Localization
- `projects/cometchat-uikit/src/lib/resources/CometChatLocalize/cometchat-localize.ts` — `CometChatLocalize` static API + `translate.pipe.ts` (impure pipe).
- Translation JSON per locale under `resources/<locale>/translation.json` (en-us, en-gb, es, fr, de, hi, ja, ko, …).

## Design Patterns
- **Signals-first state** (`signal`/`computed`/`effect`), `OnPush`, standalone components.
- **Helper-module decomposition**: large component logic split into many co-located `*-utils.ts`/`*-handler.ts` files imported by the component.
- **Optimistic UI**: pending `MediaMessage` patched with a local `getAttachments()` returning blob-URL attachments until the real send resolves.

## Critical Dependencies
- `@cometchat/chat-sdk-javascript` `^4.1.11` — message models + transport. (Lacks the multi-attachment upload surface the feature requires — see dependencies.md.)
- `@angular/core` `^21.0.0`.
