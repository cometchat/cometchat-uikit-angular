import {
  Component,
  Input,
  Output,
  EventEmitter,
  TemplateRef,
  OnInit,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ChangeDetectionStrategy,
  inject,
  computed,
  signal,
  booleanAttribute,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CometChat } from '@cometchat/chat-sdk-javascript';

import { CometChatButtonComponent } from '../base-elements/cometchat-button/cometchat-button.component';
import { CometChatOutgoingCallComponent } from '../cometchat-outgoing-call/cometchat-outgoing-call.component';
import { CometChatOngoingCallComponent } from '../cometchat-ongoing-call/cometchat-ongoing-call.component';
import { TranslatePipe } from '../../resources/CometChatLocalize/translate.pipe';
import { CallButtonsService } from '../../services/call-buttons.service';
import { CALL_LOGS_OWNER, CallStoreService } from '../../services/call-store.service';
import { CometChatPreparedCallComponent } from '../cometchat-prepared-call/cometchat-prepared-call.component';
import { CallAnnouncerService } from '../../services/call-announcer.service';
import { COMETCHAT_GLOBAL_CONFIG, GlobalConfig } from '../../services/global-config.service';
import { handleCallError } from '../../utils/call-error-handler';
import { CallWorkflow } from '../../Enums/Enums';
import { CometChatLogger } from '../../utils/CometChatLogger';
import { CometChatUIKitConstants } from '../../constants';
import { CometChatUIKitCalls } from '../../CometChatCalls';
import { CometChatUIKit } from '../../cometchat-uikit';
import { CometChatErrorBoundaryComponent } from '../base-elements/cometchat-error-boundary/cometchat-error-boundary.component';
import { CometChatLayoutDirectionDirective } from '../../utils/layout-direction.directive';

let instanceCounter = 0;

/**
 * CometChatCallButtonsComponent provides voice and video call initiation
 * buttons for both user-to-user and group calls.
 *
 * It is a thin UI layer that delegates call state management, call initiation,
 * call listener registration, and event subscriptions to `CallButtonsService`.
 * For user calls, it displays the existing `cometchat-outgoing-call` overlay.
 * For group calls, it emits `ccShowOngoingCall` via `CometChatUIEvents`.
 *
 * @example
 * ```html
 * <cometchat-call-buttons
 *   [user]="activeUser"
 *   (error)="onError($event)">
 * </cometchat-call-buttons>
 * ```
 */
@Component({
  selector: 'cometchat-call-buttons',
  hostDirectives: [{ directive: CometChatLayoutDirectionDirective, inputs: ['layoutDirection'] }],
  standalone: true,
  imports: [CommonModule, CometChatButtonComponent, CometChatOutgoingCallComponent, CometChatOngoingCallComponent, CometChatPreparedCallComponent, CometChatErrorBoundaryComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cometchat-call-buttons.component.html',
  styleUrls: ['./cometchat-call-buttons.component.css'],
})
export class CometChatCallButtonsComponent implements OnInit, OnChanges, OnDestroy {
  private callButtonsService = inject(CallButtonsService);
  private callStore = inject(CallStoreService);
  /** Names this component as the placer of a call in the call store. */
  private _placerId?: string;
  private get placerId(): string {
    return (this._placerId ??= `call-buttons-${++instanceCounter}`);
  }
  private callAnnouncer = inject(CallAnnouncerService);
  private globalConfig: Partial<GlobalConfig> | null = inject(COMETCHAT_GLOBAL_CONFIG, { optional: true });

  private hideVoiceCallButtonExplicitlySet = signal(false);
  private hideVideoCallButtonExplicitlySet = signal(false);
  private outgoingCallDisableSoundForCallsExplicitlySet = signal(false);
  private outgoingCallCustomSoundForCallsExplicitlySet = signal(false);

  private _hideVoiceCallButton = signal(false);
  private _hideVideoCallButton = signal(false);
  private _outgoingCallDisableSoundForCalls = signal(false);
  private _outgoingCallCustomSoundForCalls = signal('');

  @Input() user: CometChat.User | null = null;
  @Input() group: CometChat.Group | null = null;

  @Input({ transform: booleanAttribute })
  set hideVoiceCallButton(value: boolean) {
    this._hideVoiceCallButton.set(value);
    this.hideVoiceCallButtonExplicitlySet.set(true);
  }
  get hideVoiceCallButton(): boolean {
    return this._hideVoiceCallButton();
  }

  /** Hides the video call button when true. */
  @Input({ transform: booleanAttribute })
  set hideVideoCallButton(value: boolean) {
    this._hideVideoCallButton.set(value);
    this.hideVideoCallButtonExplicitlySet.set(true);
  }
  get hideVideoCallButton(): boolean {
    return this._hideVideoCallButton();
  }

  @Input() onVoiceCallClick: (() => void) | null = null;
  @Input() onVideoCallClick: (() => void) | null = null;
  @Input() onError: ((error: CometChat.CometChatException) => void) | null = null;

  @Input({ transform: booleanAttribute })
  set outgoingCallDisableSoundForCalls(value: boolean) { this._outgoingCallDisableSoundForCalls.set(value); this.outgoingCallDisableSoundForCallsExplicitlySet.set(true); }
  get outgoingCallDisableSoundForCalls(): boolean { return this._outgoingCallDisableSoundForCalls(); }

  @Input()
  set outgoingCallCustomSoundForCalls(value: string) { this._outgoingCallCustomSoundForCalls.set(value); this.outgoingCallCustomSoundForCallsExplicitlySet.set(true); }
  get outgoingCallCustomSoundForCalls(): string { return this._outgoingCallCustomSoundForCalls(); }

  @Input() voiceCallButtonView: TemplateRef<any> | null = null;
  @Input() videoCallButtonView: TemplateRef<any> | null = null;
  @Input() callSettingsBuilder!: typeof CometChatUIKitCalls.CallSettingsBuilder;
  @Input({ transform: booleanAttribute }) hideOverlays = false;

  @Output() error = new EventEmitter<CometChat.CometChatException>();

  readonly voiceCallIconUrl = 'assets/call.svg';
  readonly videoCallIconUrl = 'assets/video_call_button.svg';

  effectiveHideVoiceCallButton = computed(() => {
    if (this.hideVoiceCallButtonExplicitlySet()) return this._hideVoiceCallButton();
    return !CometChatUIKit.isCallingEnabled();
  });

  effectiveHideVideoCallButton = computed(() => {
    if (this.hideVideoCallButtonExplicitlySet()) return this._hideVideoCallButton();
    return !CometChatUIKit.isCallingEnabled();
  });

  effectiveOutgoingCallDisableSoundForCalls = computed(() => {
    if (this.outgoingCallDisableSoundForCallsExplicitlySet()) return this._outgoingCallDisableSoundForCalls();
    if (this.globalConfig?.disableSoundForCalls !== undefined) return this.globalConfig.disableSoundForCalls;
    return false;
  });

  effectiveOutgoingCallCustomSoundForCalls = computed(() => {
    if (this.outgoingCallCustomSoundForCallsExplicitlySet()) return this._outgoingCallCustomSoundForCalls();
    if (this.globalConfig?.customSoundForCalls !== undefined) return this.globalConfig.customSoundForCalls;
    return '';
  });

  get hasTarget(): boolean { return !!this.user || !!this.group; }
  readonly isDisabled = computed(() => this.callButtonsService.buttonsDisabled());
  /**
   * The call screens are drawn here unless an app-level `cometchat-call-host` draws them (so they
   * outlive this component), and never for a call that was answered from the incoming call card,
   * or placed from the call logs, which draw their own.
   */
  private readonly drawsScreens = computed(
    () =>
      !this.callStore.hasHost() &&
      this.callStore.direction() === 'outgoing' &&
      !this.callStore.state().owner.startsWith(CALL_LOGS_OWNER)
  );
  readonly showOutgoingCall = computed(
    () => this.drawsScreens() && this.callButtonsService.showOutgoingCallScreen() && !!this.callButtonsService.activeCall()
  );
  readonly activeCallObject = computed(() => this.callButtonsService.activeCall());
  /** The callee's device rings for this ringing-flow call: the outgoing screen says "Ringing...". */
  protected readonly calleeRinging = computed(
    () => this.callStore.flow() === 'ringing' && this.callStore.calleeRinging()
  );
  readonly showOngoingCall = computed(
    () => this.drawsScreens() && this.callButtonsService.showOngoingCall() && !!this.callButtonsService.sessionId()
  );
  readonly ongoingCallSessionId = computed(() => this.callButtonsService.sessionId());
  readonly ongoingCallWorkflow = computed(() => this.callButtonsService.isDirectCalling() ? CallWorkflow.directCalling : CallWorkflow.defaultCalling);
  /** @internal The prepared session of a ringing-flow call that was answered, drawn by the prepared call screen. */
  readonly preparedSession = computed(() =>
    this.callStore.flow() === 'ringing' ? this.callStore.session() : null
  );

  /**
   * Resolved callSettingsBuilder using 3-tier priority:
   * 1. Explicitly set @Input value (not undefined)
   * 2. GlobalConfig.callSettingsBuilder (if defined)
   * 3. null (OngoingCallService creates default internally)
   */
  get effectiveCallSettingsBuilder(): any {
    if (this.callSettingsBuilder !== undefined) return this.callSettingsBuilder;
    if (this.globalConfig?.callSettingsBuilder !== undefined) return this.globalConfig.callSettingsBuilder;
    return null;
  }

  /**
   * Whether the ongoing call is audio-only.
   * For user calls: determined from the active call object's type.
   * For group calls: determined from the isGroupAudioCall signal.
   * Matches the React `getCallBuilder()` pattern for determining audioOnlyCall.
   */
  readonly ongoingCallIsAudioOnly = computed(() => {
    if (this.callButtonsService.activeUser()) {
      return this.callButtonsService.activeCall()?.getType() === CometChatUIKitConstants.MessageTypes.audio;
    }
    return this.callButtonsService.isGroupAudioCall();
  });

  // ==================== Lifecycle ====================

  /**
   * Initializes the service and syncs user/group inputs.
   *
   * @see Requirement 9.4
   */
  ngOnInit(): void {
    this.callButtonsService.initialize();
    if (!this.hideOverlays) this.unregisterDrawing = this.callStore.registerDrawingButtons();

    if (this.user) {
      this.callButtonsService.setActiveUser(this.user);
    }
    if (this.group) {
      this.callButtonsService.setActiveGroup(this.group);
    }
  }

  /**
   * Syncs user/group input changes to the service.
   *
   * @see Requirement 6.3
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['user']) {
      this.callButtonsService.setActiveUser(this.user);
    }
    if (changes['group']) {
      this.callButtonsService.setActiveGroup(this.group);
    }
  }

  /**
   * Cleans up component-specific resources.
   * Note: Service cleanup is handled by Angular's DI when the service is destroyed.
   */
  ngOnDestroy(): void {
    // Service is a singleton - don't call its ngOnDestroy here
    // as other components may still be using it
    const last = this.unregisterDrawing?.() ?? false;
    this.unregisterDrawing = null;
    // Without a call host the screens of the call go with the last call buttons that draw them,
    // so the call goes too. With a host, they outlive this component and the call carries on.
    if (last && this.drawsScreens()) {
      this.callButtonsService.endCallWithoutScreens().catch((error: unknown) => {
        CometChatLogger.error('CometChatCallButtons', 'Ending the call of destroyed call buttons failed:', error);
      });
    }
  }

  /** Unregisters these call buttons as drawing the call screens. */
  private unregisterDrawing: (() => boolean) | null = null;

  /** What this component's call screens need, kept in the call store when a call is placed. */
  private publishScreenOptions(): void {
    this.callButtonsService.setScreenOptions(
      {
        callSettings: this.effectiveCallSettingsBuilder,
        onError: (error: CometChat.CometChatException) => this.handleError(error),
        // Only what this component was given; the host falls back to the global config.
        disableSoundForCalls: this.outgoingCallDisableSoundForCallsExplicitlySet()
          ? this._outgoingCallDisableSoundForCalls()
          : undefined,
        customSoundForCalls: this.outgoingCallCustomSoundForCallsExplicitlySet()
          ? this._outgoingCallCustomSoundForCalls()
          : undefined,
      },
      this.placerId
    );
  }

  handleRetryClick(): void {
    this.ngOnInit();
  }

  // ==================== Actions ====================

  /**
   * Handles voice call button click.
   * If a custom handler is provided, invokes it.
   * Otherwise, delegates to the service's initiateAudioCall().
   *
   * @see Requirement 7.1, 7.3
   */
  async onVoiceCallButtonClick(): Promise<void> {
    if (this.isDisabled() || !CometChatUIKit.isCallingEnabled()) return;

    try {
      if (this.onVoiceCallClick) {
        this.onVoiceCallClick();
      } else {
        // Announce call initiation for screen readers
        this.callAnnouncer.announceCallInitiation('audio');
        this.publishScreenOptions();
        await this.callButtonsService.initiateAudioCall();
      }
    } catch (err: unknown) {
      this.handleError(err);
    }
  }

  /**
   * Handles video call button click.
   * If a custom handler is provided, invokes it.
   * Otherwise, delegates to the service's initiateVideoCall().
   *
   * @see Requirement 7.2, 7.3
   */
  async onVideoCallButtonClick(): Promise<void> {
    if (this.isDisabled() || !CometChatUIKit.isCallingEnabled()) return;

    try {
      if (this.onVideoCallClick) {
        this.onVideoCallClick();
      } else {
        // Announce call initiation for screen readers
        this.callAnnouncer.announceCallInitiation('video');
        this.publishScreenOptions();
        await this.callButtonsService.initiateVideoCall();
      }
    } catch (err: unknown) {
      this.handleError(err);
    }
  }

  /**
   * Handles outgoing call cancellation from the outgoing call overlay.
   *
   * @see Requirement 5.2, 11.3
   */
  async onOutgoingCallCanceled(): Promise<void> {
    try {
      await this.callButtonsService.cancelOutgoingCall();
    } catch (err: unknown) {
      this.handleError(err);
    }
  }

  // ==================== Private Helpers ====================

  /**
   * Handles errors by emitting the `error` output and invoking the `onError` callback.
   *
   * @param err - The error to handle
   * @see Requirement 11.1, 11.2, 11.3, 11.4
   */
  private handleError(err: unknown): void {
    handleCallError(err, 'CALL_BUTTONS_ERROR', 'CometChatCallButtons', this.error, this.onError);
  }
}
