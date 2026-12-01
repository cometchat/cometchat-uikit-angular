import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { MessageBubbleAlignment } from '../../Enums/Enums';
import { CometChatFileBubbleComponent } from '../cometchat-file-bubble/cometchat-file-bubble.component';
import { CometChatTextFormatter } from '../../formatters/cometchat-text-formatter';
import { CometChatLayoutDirectionDirective } from '../../utils/layout-direction.directive';

/**
 * CometChatFilesBubble — receive-side bubble for a (multi-)file message (Phase 2).
 * Delegates to the existing `cometchat-file-bubble` (expandable file list + caption). A distinct
 * component so the batch-aware width and grouping live here; the single-attachment
 * `cometchat-file-bubble` is the deprecated primitive it delegates to.
 */
@Component({
  selector: 'cometchat-files-bubble',
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CometChatFileBubbleComponent],
  template: `<cometchat-file-bubble
    [message]="message"
    [alignment]="alignment"
      [textFormatters]="textFormatters"
  ></cometchat-file-bubble>`,
  // Batch bubbles share one width (--cometchat-multi-attachment-width, default 400px = the React
  // kit's container cap) so every message in a batch renders at the same width. In a message list
  // narrower than 560px (a phone, a thread panel) 400px plus the bubble's options strip doesn't
  // fit, and a long file name pushed the bubble off screen; there the batch width is the single
  // file bubble's own 240px, or the app's --cometchat-multi-attachment-width when that's smaller.
  styles: [`
    :host { display: block; width: 100%; }
    :host {
      --cometchat-batch-width: var(--cometchat-multi-attachment-width, 400px);
      --cometchat-file-bubble-width: 100%;
      --cometchat-file-bubble-container-max-width: var(--cometchat-batch-width);
    }
    @container cometchat-message-list (max-width: 559px) {
      :host {
        --cometchat-batch-width: min(
          var(--cometchat-multi-attachment-width, 400px),
          var(--cometchat-file-bubble-min-width, 240px)
        );
      }
    }
  `],
})
export class CometChatFilesBubbleComponent {
  @Input({ required: true }) message!: CometChat.MediaMessage;
  @Input() alignment: MessageBubbleAlignment = MessageBubbleAlignment.left;
  /**
   * Formatters applied to the caption's text. Forwarded to the bubble this one
   * delegates to, which renders the caption — nothing is applied here.
   */
  @Input() textFormatters?: CometChatTextFormatter[];
  /** Accepted for parity with other bubbles (file bubble has no interaction toggle). */
  @Input() disableInteraction = false;
}
