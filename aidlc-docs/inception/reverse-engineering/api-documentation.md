# API Documentation (Scoped)

## CometChatMessageComposerComponent — public surface (relevant subset)

### Inputs (verified subset)
- `user?: CometChat.User`, `group?: CometChat.Group`, `parentMessageId?: number`
- `text: string`
- `maxAttachments: number = 10`
- `allowedFileTypes?: string[]`, `maxFileSize?: number`
- `showAttachmentPreview: boolean = true`, `enableDragDrop: boolean = true`
- `hideAttachmentButton: boolean = false`, `hideVoiceRecordingButton: boolean = false`
- per-option hides: `hideImageAttachmentOption`, `hideVideoAttachmentOption`, `hideAudioAttachmentOption`, `hideFileAttachmentOption`
- `layout: 'single-line' | 'multiline' = 'single-line'`
- TemplateRef slots: `headerView`, `footerView`, `sendButtonView`, `auxiliaryButtonView`, `attachmentIconView`, `voiceRecordingIconView`, `emojiIconView`
- `attachmentOptions?: CometChatMessageComposerAction[]`

### Outputs
- `textChange`, `sendButtonClick`, `error`, `closePreview`, `attachmentAdded(File)`, `attachmentRemoved(File)`, `mentionSelected`

### Signals / computeds (verified)
- `composerText: signal<string>`
- `attachments: signal<AttachmentFile[]>`
- `isRecording: signal<boolean>`
- `hasAttachments = computed(() => attachments().length > 0)`
- `attachmentCount = computed(() => attachments().length)`
- `canAddMoreAttachments = computed(() => attachments().length < maxAttachments)`
- `canSend = computed(() => composerText().trim().length > 0 || attachments().length > 0 || isRecording())`
- `showVoiceButton = computed(() => !composerText().trim().length && !isRecording())`  ← **does NOT currently consider attachments**; mic-hide-on-attachments is a new change.

### AttachmentFile (current model — `cometchat-message-composer.types.ts`)
```ts
interface AttachmentFile {
  id: string;
  file: File;
  type: 'image' | 'video' | 'audio' | 'file';
  name: string;
  size: number;
  thumbnailUrl?: string;
  uploadProgress: number;
  status: 'pending' | 'uploading' | 'uploaded' | 'error';
  errorMessage?: string;
}
```
> Gap vs. design doc `AttachmentTile`: no `fileId` (SDK-assigned), no `mimeType`, no byte `loaded`/`total`, no `attachment` ref, no `rejected` vs `failed` distinction, no `muid`. The tray state model will extend/replace this.

## CometChat JS SDK — media surface

### Currently used (exists in 4.1.11)
- `new CometChat.MediaMessage(receiverId, file, type, receiverType)`
- `setMuid`, `setSentAt`, `setParentMessageId`, `setQuotedMessage`, `setMetadata`
- `CometChat.sendMediaMessage(mediaMessage) => Promise<BaseMessage>`
- Received attachment: `message.getAttachments()` → `[{ getUrl(), getName(), getMimeType(), getSize(), getExtension() }]`
- Constants: `CometChat.MESSAGE_TYPE.{IMAGE,VIDEO,AUDIO,FILE}`, `CometChat.RECEIVER_TYPE.{USER,GROUP}`

### Required by design doc but ABSENT today (confirmed by code search)
- `CometChat.uploadFiles(files, listener, options?) => { muid, fileIds }`
- `cancelFileUpload(muid, fileId)`, `retryFileUpload(muid, fileId)`, `clearUploadGroup(muid)`
- `MediaUploadListener` (`onProgress` / `onFileUploaded` / `onFileError` / `onFileFailure` / `onComplete`)
- `MediaMessage.setAttachments(Attachment[])` / `getAttachments()` write-side / `setCaption`
- A getter to read the configured **max file count** setting
> These are owned by the companion JS SDK ticket (ENG-36751). Angular work is blocked on / must mock against this surface.

## Message bubble resolution
- `CometChatMessageBubbleComponent.getBubbleType()` reads `message.getCategory()` + `message.getType()`.
- `BUBBLE_TYPE_MAP` / `CONTENT_TYPE_MAP` map type → content key; template branches `@if (contentType === 'image' | 'video' | 'audio' | 'file' | ...)`.
- A new GalleryBubble plugs in here: add component to `imports`, add map entries, add a `@if` branch, and decide the dispatch rule (design doc: GalleryBubble for **every** media message).

## Localization API
- `CometChatLocalize.getLocalizedString(key)`, `setCurrentLanguage(lang)`, `init(settings)`, `addTranslation(resources)`.
- Pipe: `{{ 'key' | translate }}` / `{{ 'key' | translate:{param} }}`.
- Existing composer keys include: `message_composer_attachments`, `message_composer_add_attachment`, `message_composer_remove_attachment`, `message_composer_file_size_error`, `message_composer_file_type_error`, `message_composer_send`, `message_composer_voice_recording`, … (reuse before adding new keys).
