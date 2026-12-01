/**
 * Audio and video players stay left-to-right in every layout direction (RTL plan NG4.1,
 * ENG-41297, QA row 31). The player element carries `dir="ltr"`, which wins over the global
 * setting, an enclosing component's `layoutDirection` and the page direction. The bubble around
 * the player still follows the layout.
 */
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ensureSdkReady, sdkCleanup } from './testing';
import { CometChatLayoutDirectionDirective } from './utils/layout-direction.directive';
import { setGlobalLayoutDirection } from './utils/layout-direction';
import { CometChatAudioBubbleComponent } from './components/cometchat-audio-bubble/cometchat-audio-bubble.component';
import { CometChatAudiosBubbleComponent } from './components/cometchat-audios-bubble/cometchat-audios-bubble.component';
import { CometChatVoiceNoteBubbleComponent } from './components/cometchat-voice-note-bubble/cometchat-voice-note-bubble.component';
import { CometChatVideoBubbleComponent } from './components/cometchat-video-bubble/cometchat-video-bubble.component';
import { CometChatVideosBubbleComponent } from './components/cometchat-videos-bubble/cometchat-videos-bubble.component';
import { CometChatAttachmentTileComponent } from './components/cometchat-attachment-tile/cometchat-attachment-tile.component';
import { CometChatFullScreenViewerComponent } from './components/base-elements/cometchat-fullscreen-viewer/cometchat-fullscreen-viewer.component';
import { CometChatMediaRecorderComponent } from './components/base-elements/cometchat-media-recorder/cometchat-media-recorder.component';
import { MessageBubbleAlignment } from './Enums/Enums';
import type { AttachmentFile } from './components/cometchat-message-composer/cometchat-message-composer.types';

/** Stand-in for an enclosing public kit component (same host directive as every public one). */
@Component({
  selector: 'cometchat-test-kit',
  standalone: true,
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  template: '<ng-content />',
})
class KitComponent {}

function mediaMessage(type: 'audio' | 'video', count: number, audioType?: string): unknown {
  const attachments = Array.from({ length: count }, (_, i) => ({
    name: `${type}-${i + 1}.${type === 'audio' ? 'mp3' : 'mp4'}`,
    url: `https://example.com/${type}-${i + 1}.${type === 'audio' ? 'mp3' : 'mp4'}`,
    mimeType: type === 'audio' ? 'audio/mpeg' : 'video/mp4',
    extension: type === 'audio' ? 'mp3' : 'mp4',
    size: 1024,
    metadata: { duration: 30 },
  }));
  return {
    getAttachments: () => attachments,
    getAttachment: () => attachments[0],
    getText: () => '',
    getData: () => ({}),
    getMetadata: () => (audioType ? { audioType } : {}),
    getSender: () => ({ getUid: () => 'superhero1', getName: () => 'Hero' }),
    getReceiverType: () => 'user',
    getReceiver: () => 'superhero2',
    getType: () => type,
    getId: () => 1,
    getSentAt: () => 0,
  };
}

const audioTile = {
  id: 't1',
  fileId: 'f1',
  file: new File([new Uint8Array(1)], 'تسجيل.mp3', { type: 'audio/mpeg' }),
  type: 'audio',
  name: 'تسجيل.mp3',
  size: 100,
  mimeType: 'audio/mpeg',
  uploadProgress: 100,
  status: 'uploaded',
} as unknown as AttachmentFile;

/** Each case: the player markup, and the selector of the element that must stay LTR. */
const cases: { name: string; markup: string; player: string; min?: number }[] = [
  {
    name: 'audio bubble (every audio row, expanded)',
    markup: '<cometchat-audio-bubble [message]="audios2" [alignment]="left" />',
    player: '.cometchat-audio-bubble__audio-item',
  },
  {
    name: 'voice-note bubble',
    markup: '<cometchat-voice-note-bubble [message]="voiceNote" [alignment]="right" />',
    player: '.cometchat-audio-bubble__audio-item',
  },
  {
    name: 'audios bubble',
    markup: '<cometchat-audios-bubble [message]="audios2" [alignment]="left" />',
    player: '.cometchat-audios-bubble__item',
    min: 2,
  },
  {
    name: 'video bubble',
    markup: '<cometchat-video-bubble [message]="video1" [alignment]="left" />',
    player: '.cometchat-video-bubble__video-wrapper',
  },
  {
    name: 'videos bubble (grid)',
    markup: '<cometchat-videos-bubble [message]="videos2" [alignment]="right" />',
    player: '.cometchat-video-bubble__video-wrapper',
    min: 2,
  },
  {
    name: 'attachment tile audio card',
    markup: '<cometchat-attachment-tile [tile]="audioTile" />',
    player: '.cometchat-attachment-tile__card--audio',
  },
  {
    name: 'full-screen viewer video',
    markup:
      '<cometchat-fullscreen-viewer [isOpen]="true" mediaType="video" url="https://example.com/v.mp4" />',
    player: 'video.cometchat-fullscreen-viewer__body-video',
  },
  {
    name: 'full-screen viewer audio',
    markup:
      '<cometchat-fullscreen-viewer [isOpen]="true" mediaType="audio" url="https://example.com/a.mp3" />',
    player: 'audio.cometchat-fullscreen-viewer__body-audio',
  },
  {
    name: 'media recorder strip',
    markup: '<cometchat-media-recorder [autoRecording]="false" />',
    player: '.cometchat-media-recorder__strip',
  },
];

function render(markup: string) {
  @Component({
    standalone: true,
    imports: [
      KitComponent,
      CometChatAudioBubbleComponent,
      CometChatAudiosBubbleComponent,
      CometChatVoiceNoteBubbleComponent,
      CometChatVideoBubbleComponent,
      CometChatVideosBubbleComponent,
      CometChatAttachmentTileComponent,
      CometChatFullScreenViewerComponent,
      CometChatMediaRecorderComponent,
    ],
    template: markup,
  })
  class Host {
    left = MessageBubbleAlignment.left;
    right = MessageBubbleAlignment.right;
    audios2 = mediaMessage('audio', 2);
    voiceNote = mediaMessage('audio', 1, 'voiceNote');
    video1 = mediaMessage('video', 1);
    videos2 = mediaMessage('video', 2);
    audioTile = audioTile;
  }
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  // The audio bubble shows its extra rows once expanded.
  const expand = root.querySelector<HTMLButtonElement>('.cometchat-audio-bubble__expand-indicator');
  if (expand) {
    expand.click();
    fixture.detectChanges();
  }
  return { fixture, root };
}

function expectPlayersLtr(root: HTMLElement, selector: string, min = 1): HTMLElement[] {
  const players = Array.from(root.querySelectorAll<HTMLElement>(selector));
  expect(players.length).toBeGreaterThanOrEqual(min);
  for (const p of players) {
    expect(p.getAttribute('dir')).toBe('ltr');
    // Nothing between the player and its contents overrides it: the nearest [dir] is the player.
    expect(p.closest('[dir]')).toBe(p);
  }
  return players;
}

describe('audio and video players stay left-to-right (NG4.1, QA row 31)', () => {
  beforeAll(async () => {
    await ensureSdkReady();
  });

  afterAll(async () => {
    await sdkCleanup();
  });

  afterEach(() => {
    setGlobalLayoutDirection('auto');
    document.documentElement.removeAttribute('dir');
    document.documentElement.style.direction = '';
    TestBed.resetTestingModule();
  });

  for (const c of cases) {
    describe(c.name, () => {
      it("under the global 'rtl' setting", () => {
        setGlobalLayoutDirection('rtl');
        const { root } = render(c.markup);
        expectPlayersLtr(root, c.player, c.min);
      });

      it("under a parent with layoutDirection='rtl'", () => {
        const { root } = render(`<cometchat-test-kit layoutDirection="rtl">${c.markup}</cometchat-test-kit>`);
        expect(root.querySelector('cometchat-test-kit')?.getAttribute('dir')).toBe('rtl');
        expectPlayersLtr(root, c.player, c.min);
      });

      it('under a right-to-left page', () => {
        document.documentElement.dir = 'rtl';
        document.documentElement.style.direction = 'rtl';
        const { root } = render(c.markup);
        expectPlayersLtr(root, c.player, c.min);
      });

      it('with nothing set', () => {
        const { root } = render(c.markup);
        expectPlayersLtr(root, c.player, c.min);
      });
    });
  }

  it('the bubble around the player still follows the layout', () => {
    setGlobalLayoutDirection('rtl');
    const { root } = render('<cometchat-audio-bubble [message]="audios2" [alignment]="left" />');
    expect(root.querySelector('cometchat-audio-bubble')?.getAttribute('dir')).toBe('rtl');
    expect(root.querySelector('.cometchat-audio-bubble__container')?.getAttribute('dir')).toBeNull();
  });

  it('an unsupported audios-bubble row is a file row and follows the layout', () => {
    const { fixture, root } = render(
      '<cometchat-test-kit layoutDirection="rtl"><cometchat-audios-bubble [message]="audios2" [alignment]="left" /></cometchat-test-kit>'
    );
    const bubble = fixture.debugElement.query(
      (d) => d.componentInstance instanceof CometChatAudiosBubbleComponent
    ).componentInstance as unknown as { onAudioError(i: number): void };
    bubble.onAudioError(0);
    fixture.detectChanges();
    const rows = root.querySelectorAll<HTMLElement>('.cometchat-audios-bubble__item');
    expect(rows[0].getAttribute('dir')).toBeNull();
    expect(rows[1].getAttribute('dir')).toBe('ltr');
  });

  it('file names in players keep their own direction', () => {
    const { root } = render('<cometchat-attachment-tile [tile]="audioTile" />');
    expect(root.querySelector('.cometchat-attachment-tile__name')?.getAttribute('dir')).toBe('auto');
  });

  it('the media recorder itself follows the layout; only its strip is LTR', () => {
    const { root } = render(
      '<cometchat-test-kit layoutDirection="rtl"><cometchat-media-recorder [autoRecording]="false" /></cometchat-test-kit>'
    );
    expect(root.querySelector('.cometchat-media-recorder--inline')?.getAttribute('dir')).toBeNull();
    expect(root.querySelector('.cometchat-media-recorder__strip')?.getAttribute('dir')).toBe('ltr');
  });
});

describe('the wrapper bubbles pass their alignment on to the bubble they render', () => {
  beforeAll(async () => {
    await ensureSdkReady();
  });

  afterAll(async () => {
    await sdkCleanup();
  });

  afterEach(() => TestBed.resetTestingModule());

  /** The alignment the inner bubble got, for each alignment given to the wrapper. */
  function innerAlignments(wrapper: string, message: string, inner: string): unknown[] {
    return ['left', 'right'].map((side) => {
      TestBed.resetTestingModule();
      const { fixture } = render(`<${wrapper} [message]="${message}" [alignment]="${side}" />`);
      const host = fixture.debugElement.query((el) => el.name === inner);
      return (host?.componentInstance as { alignment?: unknown } | undefined)?.alignment;
    });
  }

  it('voice-note bubble -> audio bubble', () => {
    expect(innerAlignments('cometchat-voice-note-bubble', 'voiceNote', 'cometchat-audio-bubble')).toEqual([
      MessageBubbleAlignment.left,
      MessageBubbleAlignment.right,
    ]);
  });

  it('videos bubble -> video bubble', () => {
    expect(innerAlignments('cometchat-videos-bubble', 'videos2', 'cometchat-video-bubble')).toEqual([
      MessageBubbleAlignment.left,
      MessageBubbleAlignment.right,
    ]);
  });
});
