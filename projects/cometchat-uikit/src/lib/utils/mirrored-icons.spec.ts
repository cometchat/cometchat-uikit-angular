/**
 * Directional icons that mirror in RTL (NG2.1): the URL and message-icon lists, the shared
 * stylesheet, and which kit templates carry the mirror class.
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MIRROR_ICON_CLASS, isMirroredIcon, isMirroredMessageIcon } from './mirrored-icons';

const LIB = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(LIB, rel), 'utf8');

describe('mirrored icons (NG2.1)', () => {
  it('uses the shared class name', () => {
    expect(MIRROR_ICON_CLASS).toBe('cometchat-icon--mirror');
  });

  describe('isMirroredIcon', () => {
    it.each([
      'assets/arrow_back.svg',
      'assets/arrow_forward.svg',
      'assets/chevron_right.svg',
      'assets/right-arrow.svg',
      'assets/send_fill.svg',
      'assets/reply.svg',
      'assets/reply_in_thread.svg',
      'assets/conversations_thread.svg',
      'assets/Copy.svg',
      'assets/send_message_privately.svg',
      'assets/sticker.svg',
      'assets/sticker_fill.svg',
      'assets/videocam.svg',
      'assets/video_call.svg',
      'assets/video_call_button.svg',
      'assets/conversations_video-message.svg',
      'assets/call_made.svg',
      'assets/call_received.svg',
      'assets/missedCallIcon.svg',
      'assets/phone_incoming_no_fill.svg',
      'assets/phone_outgoing_no_fill.svg',
      'assets/phone_missed_no_fill.svg',
      'assets/incoming_video_no_fill.svg',
      'assets/outgoing_video_no_fill.svg',
      'assets/missed_video_call_no_fill.svg',
      'assets/conversations_incoming-voice-call.svg',
      'assets/conversations_outgoing-video-call.svg',
      '/assets/Copy.svg',
    ])('mirrors the directional icon %s', (url) => {
      expect(isMirroredIcon(url)).toBe(true);
    });

    it.each([
      // a bare handset, the hung-up handset
      'assets/call.svg',
      'assets/audio_call_button.svg',
      'assets/call_end_no_fill.svg',
      // mic, attach, emoji, close, search
      'assets/mic.svg',
      'assets/add_circle.svg',
      'assets/attach_file.svg',
      'assets/mood.svg',
      'assets/close.svg',
      'assets/search.svg',
      // read-receipt ticks, pin
      'assets/status_read.svg',
      'assets/conversations_read.svg',
      'assets/keep.svg',
      'assets/keep_off.svg',
      // media controls
      'assets/play_arrow.svg',
      'assets/pause.svg',
      'assets/volume_up.svg',
      // file types, flags, others
      'assets/file_type_pdf.svg',
      'assets/flags.svg',
      'assets/delete.svg',
      'assets/translate.svg',
      'assets/photo.svg',
      // vertical arrows have no direction to mirror
      'assets/send-message.svg',
      'assets/keyboard_arrow_down.svg',
      'assets/dropdown-arrow.svg',
    ])('leaves %s as drawn', (url) => {
      expect(isMirroredIcon(url)).toBe(false);
    });

    it("leaves an app's own icon as drawn", () => {
      expect(isMirroredIcon('https://example.com/reply.svg')).toBe(false);
      expect(isMirroredIcon('my-assets/Copy.svg')).toBe(false);
      expect(isMirroredIcon('')).toBe(false);
      expect(isMirroredIcon(undefined)).toBe(false);
      expect(isMirroredIcon(null)).toBe(false);
    });
  });

  describe('isMirroredMessageIcon', () => {
    it.each([
      'video',
      'sticker',
      'incoming-audio-call',
      'outgoing-audio-call',
      'incoming-video-call',
      'outgoing-video-call',
      'meeting-video-call',
      'meeting-incoming-audio',
      'meeting-outgoing-video',
    ])('mirrors %s', (name) => {
      expect(isMirroredMessageIcon(name)).toBe(true);
    });

    it.each(['image', 'audio', 'file', 'poll', 'link', 'deleted', 'meeting-audio-call', 'none', 'unsupported'])(
      'leaves %s as drawn',
      (name) => {
        expect(isMirroredMessageIcon(name)).toBe(false);
      },
    );
  });

  it('every mirrored kit URL points at an asset that exists', () => {
    const source = read('utils/mirrored-icons.ts');
    const names = [...source.matchAll(/^\s+'([^']+\.svg)',$/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(30);
    for (const name of names) {
      expect(fs.existsSync(path.join(LIB, 'assets', name)), name).toBe(true);
    }
  });

  describe('stylesheet', () => {
    it('flips the class under :dir(rtl) with the scale property, so an existing transform is kept', () => {
      const css = read('styles/mirrored-icons.css');
      expect(css).toMatch(/\.cometchat-icon--mirror:dir\(rtl\)\s*\{\s*scale:\s*-1 1;\s*\}/);
      expect(css).not.toMatch(/\[dir=/);
      expect(css).not.toMatch(/transform:/);
    });

    it('ships with the global kit stylesheet', () => {
      expect(read('styles/css-variables.css')).toContain("@import './mirrored-icons.css';");
    });
  });

  describe('kit templates', () => {
    const hasMirroredClass = (rel: string, cls: string): boolean => {
      const html = read(rel);
      const re = new RegExp(`class="[^"]*\\b${cls}\\b[^"]*\\bcometchat-icon--mirror\\b`);
      return re.test(html);
    };

    it.each([
      ['components/cometchat-message-header/cometchat-message-header.component.html', 'cometchat-message-header__back-button-icon'],
      ['components/cometchat-search/cometchat-search.component.html', 'cometchat-search__back-button-icon'],
      ['components/cometchat-notification-feed/cometchat-notification-feed.component.html', 'cometchat-notification-feed__header-back'],
      ['components/cometchat-call-logs/cometchat-call-logs.component.html', 'cometchat-call-logs__list-item-subtitle-icon'],
      ['components/base-elements/cometchat-context-menu/cometchat-context-menu.component.html', 'cometchat-menu-list__group-chevron'],
      ['components/base-elements/cometchat-thread-view/cometchat-thread-view.component.html', 'cometchat-thread-view__icon'],
      ['components/cometchat-ai-assistant-chat/cometchat-ai-assistant-chat.component.html', 'cometchat-ai-assistant-chat__suggested-message-icon'],
      ['components/cometchat-ai-assistant-chat/cometchat-ai-assistant-chat.component.html', 'cometchat-ai-assistant-chat__bubble-copy-icon'],
      ['components/cometchat-stickers-keyboard/cometchat-stickers-keyboard.component.html', 'cometchat-stickers-keyboard__empty-icon-mask'],
      ['components/cometchat-saved-messages/cometchat-saved-messages.component.html', 'cometchat-saved-messages__row-thread-icon'],
      ['components/cometchat-search/cometchat-search-messages-list/cometchat-search-messages-list.component.html', 'cometchat-search__messages-subtitle-icon-thread'],
      ['components/cometchat-message-composer/cometchat-message-composer.component.html', 'cometchat-message-composer__toolbar-icon--bullet-list'],
      ['components/cometchat-message-composer/cometchat-message-composer.component.html', 'cometchat-message-composer__toolbar-icon--blockquote'],
    ])('%s: .%s mirrors', (rel, cls) => {
      expect(hasMirroredClass(rel, cls)).toBe(true);
    });

    it.each([
      ['components/cometchat-message-composer/cometchat-message-composer.component.html', 'cometchat-message-composer__toolbar-icon--ordered-list'],
      ['components/base-elements/cometchat-message-preview/cometchat-message-preview.component.html', 'cometchat-message-preview__close'],
      ['components/cometchat-ai-assistant-chat/cometchat-ai-assistant-chat.component.html', 'cometchat-ai-assistant-chat__send-button-icon'],
    ])('%s: .%s is never mirrored', (rel, cls) => {
      expect(hasMirroredClass(rel, cls)).toBe(false);
    });

    it('the numbered-list icon gets its own RTL drawing instead (numbers keep reading 1, 2, 3)', () => {
      const css = read('components/cometchat-message-composer/cometchat-message-composer.component.css');
      expect(css).toMatch(
        /\.cometchat-message-composer__toolbar-icon--ordered-list:dir\(rtl\)\s*\{[^}]*number-list-format-rtl\.svg/,
      );
      expect(fs.existsSync(path.join(LIB, 'assets/number-list-format-rtl.svg'))).toBe(true);
    });
  });
});
