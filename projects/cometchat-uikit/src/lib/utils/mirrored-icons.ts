/**
 * Directional icons that mirror in right-to-left layouts (RTL plan NG2.1, ported from the
 * React kit's RE2.1). Internal: there is no public API for icon mirroring.
 *
 * The design's web list: back/forward arrows, sideways chevrons, send, reply and
 * call-direction arrows (also when paired with a handset or a videocam: phone_callback,
 * phone_missed, missed_video_call), plus videocam, content_copy, chat and sticky_note_2.
 * Never mirrored: a bare handset, the hung-up handset, mic, attach, emoji, close, search,
 * read-receipt ticks, pin, media controls, file types, logos, flags and vertical arrows.
 *
 * The class {@link MIRROR_ICON_CLASS} flips an icon under `:dir(rtl)`; the rule lives in the
 * global stylesheet `styles/mirrored-icons.css` (imported by `css-variables.css`), so it
 * reaches every component whatever its view encapsulation. Icons drawn by kit markup carry
 * the class directly; icons chosen at runtime (an `iconURL` handed to a button or a menu)
 * get it through {@link isMirroredIcon}, which only knows the kit's own asset URLs, so an
 * app's own icon is left as drawn.
 */

/** The class that mirrors an icon under `:dir(rtl)` (styles/mirrored-icons.css). */
export const MIRROR_ICON_CLASS = 'cometchat-icon--mirror';

/** The kit's directional assets (file names under `assets/`). */
const MIRRORED_ASSET_NAMES: readonly string[] = [
  // Back / forward arrows and sideways chevrons
  'arrow_back.svg',
  'arrow_forward.svg',
  'forward.svg',
  'right-arrow.svg',
  'chevron_left.svg',
  'chevron_right.svg',
  // Send
  'send_fill.svg',
  'Send.svg',
  // Reply and reply-in-thread
  'reply.svg',
  'reply_all.svg',
  'reply_in_thread.svg',
  'conversations_thread.svg',
  // content_copy
  'Copy.svg',
  'content_copy.svg',
  'copy-text.svg',
  // chat (send message privately)
  'chat.svg',
  'send_message_privately.svg',
  // sticky_note_2
  'sticker.svg',
  'sticker_fill.svg',
  'conversations_sticker-message.svg',
  // videocam
  'videocam.svg',
  'video_call.svg',
  'video_call_button.svg',
  'video_filter_icon.svg',
  'call-log_video.svg',
  'conversations_video-message.svg',
  // Call-direction arrows, alone or with a handset / videocam
  'call_made.svg',
  'call_received.svg',
  'call_missed.svg',
  'call_missed_outgoing.svg',
  'missedCallIcon.svg',
  'phone_incoming.svg',
  'phone_incoming_no_fill.svg',
  'phone_outgoing.svg',
  'phone_outgoing_no_fill.svg',
  'phone_missed.svg',
  'phone_missed_no_fill.svg',
  'incoming_video.svg',
  'incoming_video_no_fill.svg',
  'outgoing_video.svg',
  'outgoing_video_no_fill.svg',
  'missed_video_call.svg',
  'missed_video_call_no_fill.svg',
  'conversations_incoming-voice-call.svg',
  'conversations_outgoing-voice-call.svg',
  'conversations_missed-voice-call.svg',
  'conversations_incoming-video-call.svg',
  'conversations_outgoing-video-call.svg',
  'conversations_missed-video-call.svg',
];

/** The URLs the kit uses for those assets (`assets/x.svg`, or `/assets/x.svg`). */
const MIRRORED_ICON_URLS: ReadonlySet<string> = new Set(
  MIRRORED_ASSET_NAMES.flatMap((name) => [`assets/${name}`, `/assets/${name}`]),
);

/**
 * Whether an icon URL is one of the kit's own directional icons, which mirror in RTL.
 * Any other URL, such as an app's own icon, is left as drawn.
 */
export function isMirroredIcon(url: string | null | undefined): boolean {
  return typeof url === 'string' && MIRRORED_ICON_URLS.has(url);
}

/**
 * Message-type icon names (the modifiers of the conversation subtitle and message preview
 * icons) whose glyph is directional: the videocam, sticky_note_2 and the call icons that
 * pair a handset or a videocam with a call-direction arrow.
 */
const MIRRORED_MESSAGE_ICON_NAMES: ReadonlySet<string> = new Set([
  'video',
  'sticker',
  // conversation subtitle (a handset or videocam with a call-direction arrow, and the meeting videocam)
  'incoming-audio-call',
  'outgoing-audio-call',
  'incoming-video-call',
  'outgoing-video-call',
  'meeting-video-call',
  // message preview
  'meeting-incoming-audio',
  'meeting-outgoing-audio',
  'meeting-incoming-video',
  'meeting-outgoing-video',
]);

/** Whether a message-type icon (by its modifier name) mirrors in RTL. */
export function isMirroredMessageIcon(name: string | null | undefined): boolean {
  return typeof name === 'string' && MIRRORED_MESSAGE_ICON_NAMES.has(name);
}
