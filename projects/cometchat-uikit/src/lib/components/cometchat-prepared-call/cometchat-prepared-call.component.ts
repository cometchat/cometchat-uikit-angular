import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { CometChat } from '@cometchat/chat-sdk-javascript';
import { TranslatePipe } from '../../resources/CometChatLocalize/translate.pipe';
import { CallStoreService, type RingingSession } from '../../services/call-store.service';
import { releaseSession } from '../../services/ringing-sessions';
import { STATUS_POLL_MS, currentRingingContext, leaveSession, readCallStatus } from '../../services/ringing-call.service';
import { CallAnnouncerService } from '../../services/call-announcer.service';
import { CometChatCallEvents } from '../../events/CometChatCallEvents';
import { handleCallError } from '../../utils/call-error-handler';

/**
 * How many status reads in a row may show the call still going before the reads stop, in case the
 * Calls SDK never says that the connection is back.
 */
export const MAX_LIVE_STATUS_READS = 20;

/**
 * @internal The ongoing call screen of a ringing-flow call: it joins the session the Calls SDK
 * prepared while the call rang, since `generateToken` and `joinSession` are refused while a session
 * is prepared. It looks like `cometchat-ongoing-call` and ends the same way: on leaving, or when
 * the call closes. Ending also clears the call store and publishes `ccCallEnded`.
 *
 * It also ends when the connection is lost for good. The session is a 1:1 call, and when the Calls
 * SDK gives up on a 1:1 call's connection it tries to end the room over that dead connection, which
 * fails, and it never reports leaving: the screen would stay up with an error. So a connection
 * failure that can't recover ends the call here, and while the connection is down the call's status
 * is read, so a call that ended meanwhile ends here too.
 */
@Component({
  selector: 'cometchat-prepared-call',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cometchat-prepared-call.component.html',
  styleUrls: ['./cometchat-prepared-call.component.css'],
})
export class CometChatPreparedCallComponent implements AfterViewInit, OnDestroy {
  private readonly store = inject(CallStoreService);
  private readonly callAnnouncer = inject(CallAnnouncerService);

  /** The session the Calls SDK prepared while the call rang. */
  @Input({ required: true }) session!: RingingSession;
  /** The call, for the `ccCallEnded` event. */
  @Input() call: CometChat.Call | null = null;
  @Input() onError: ((error: CometChat.CometChatException) => void) | null = null;
  /** Called after the call ends, once the store is cleared. */
  @Input() onCallEnded: (() => void) | null = null;

  @Output() callEnded = new EventEmitter<void>();
  /** Errors also go to `onError`; this emitter only satisfies the shared error handler. */
  private readonly errors = new EventEmitter<CometChat.CometChatException>();

  @ViewChild('callScreenFrame', { static: true }) callScreenFrame!: ElementRef<HTMLDivElement>;

  private unsubscribers: (() => void)[] = [];
  private joined = false;
  private ended = false;
  private stopStatusReads: (() => void) | null = null;

  ngAfterViewInit(): void {
    if (this.joined) return;
    this.joined = true;
    const session = this.session;
    this.unsubscribers = [
      session.addEventListener('onSessionLeft', () => this.end()),
      session.addEventListener('onConnectionClosed', () => this.end()),
      session.addEventListener('onLeaveSessionButtonClicked', () => {
        void session.leave();
      }),
      session.addEventListener('onConnectionFailed', (failure?: unknown) => {
        if ((failure as { recoverable?: unknown } | null | undefined)?.recoverable === false) this.endLostCall();
        else this.readStatusWhileLost();
      }),
      session.addEventListener('onConnectionLost', () => this.readStatusWhileLost()),
      session.addEventListener('onConnectionRestored', () => this.stopReadingStatus()),
    ];
    const fail = (error: unknown): void => {
      if (this.ended) return;
      handleCallError(error, 'ONGOING_CALL_ERROR', 'CometChatPreparedCall', this.errors, this.onError);
      this.end();
    };
    Promise.resolve(session.join(this.callScreenFrame.nativeElement)).then(result => {
      if (result && (result as { error?: unknown }).error) fail((result as { error?: unknown }).error);
    }, fail);
  }

  ngOnDestroy(): void {
    this.unsubscribers.forEach(unsubscribe => unsubscribe());
    this.unsubscribers = [];
    this.stopReadingStatus();
  }

  /** Keeps Escape from ending the call by accident; the Calls SDK handles it. */
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') event.stopPropagation();
  }

  /** The connection is gone and so is the call: leave what is left of the session, and end. */
  private endLostCall(): void {
    if (this.ended) return;
    void leaveSession(this.session, this.call?.getSessionId?.());
    this.end();
  }

  /** Read the call's status every few seconds until the connection is back, and end if it is over. */
  private readStatusWhileLost(): void {
    const sessionId = this.call?.getSessionId?.();
    if (this.ended || this.stopStatusReads || !sessionId) return;
    const context = currentRingingContext();
    let reading = false;
    let liveReads = 0;
    const timer = setInterval(() => {
      if (reading) return;
      reading = true;
      void readCallStatus(sessionId, context)
        .then(status => {
          // Unread while the network is down.
          if (!status) return;
          if (status !== 'ongoing' && status !== 'initiated') {
            this.endLostCall();
          } else if (++liveReads >= MAX_LIVE_STATUS_READS) {
            this.stopReadingStatus();
          }
        })
        .finally(() => {
          reading = false;
        });
    }, STATUS_POLL_MS);
    this.stopStatusReads = () => clearInterval(timer);
  }

  private stopReadingStatus(): void {
    this.stopStatusReads?.();
    this.stopStatusReads = null;
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    this.stopReadingStatus();
    // The call is over, so the next call waits for this session to close before it prepares.
    releaseSession(this.session);
    this.callAnnouncer.announceCallEnded();
    this.store.reset();
    if (this.call) CometChatCallEvents.ccCallEnded.next(this.call);
    this.callEnded.emit();
    this.onCallEnded?.();
  }
}
