# Component Inventory (Scoped to feature touch-points)

## Composer
- `CometChatMessageComposerComponent` (`cometchat-message-composer`) — text/media input + send. Decomposed into ~25 co-located helper modules.

## Media bubbles (receive-side)
- `CometChatMessageBubbleComponent` (`cometchat-message-bubble`) — bubble type resolver/host.
- `CometChatImageBubbleComponent` (`cometchat-image-bubble`) — already does multi-image grid + fullscreen (precedent for GalleryBubble).
- `CometChatVideoBubbleComponent` (`cometchat-video-bubble`).
- `CometChatAudioBubbleComponent` (`cometchat-audio-bubble`).
- `CometChatFileBubbleComponent` (`cometchat-file-bubble`).
- `CometChatStickerBubbleComponent` (`cometchat-sticker-bubble`).

## Viewer
- `CometChatFullScreenViewerComponent` (`cometchat-full-screen-viewer`) — existing image pager; to be extended to image+video "download all".

## Services / resources
- `MessageComposerService` — send + upload-progress signals.
- `CometChatLocalize` + `translate` pipe — i18n.
- Global theme tokens — `src/lib/styles/css-variables.css`.

## New components implied by the feature (do not exist yet)
- `CometChatAttachmentTray` (`cometchat-attachment-tray`) — composer staging strip. **[primary focus of this run]**
- `CometChatAttachmentTile` (`cometchat-attachment-tile`) — one staged item.
- `CometChatGalleryBubble` (`cometchat-gallery-bubble`) — multi-attachment receive bubble.

## Counts
- **In-scope existing components**: ~8
- **New components to add**: 3 (2 composer-side prioritized first, 1 bubble-side)
