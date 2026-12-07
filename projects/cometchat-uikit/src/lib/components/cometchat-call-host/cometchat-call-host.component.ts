import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
} from '@angular/core';
import { TranslatePipe } from '../../resources/CometChatLocalize/translate.pipe';
import { CometChatOutgoingCallComponent } from '../cometchat-outgoing-call/cometchat-outgoing-call.component';
import { CometChatOngoingCallComponent } from '../cometchat-ongoing-call/cometchat-ongoing-call.component';
import { CometChatPreparedCallComponent } from '../cometchat-prepared-call/cometchat-prepared-call.component';
import { CallStoreService } from '../../services/call-store.service';
import { CallButtonsService } from '../../services/call-buttons.service';
import { CometChatCallEvents } from '../../events/CometChatCallEvents';
import { CallWorkflow } from '../../Enums/Enums';
import { CometChatUIKitConstants } from '../../constants';
import { COMETCHAT_GLOBAL_CONFIG, GlobalConfig } from '../../services/global-config.service';

/**
 * Draws the screens of a call placed from the call buttons (or answered from the incoming call
 * card), so they stay up when the button that placed the call is destroyed, as it is when the user
 * opens another chat. Put one `<cometchat-call-host>` at the root of the app; while it is mounted
 * the call buttons leave drawing to it. Without one, a call ends when the last call buttons that
 * draw its screens are destroyed.
 *
 * @example
 * ```html
 * <router-outlet />
 * <cometchat-call-host />
 * ```
 */
@Component({
  selector: 'cometchat-call-host',
  standalone: true,
  imports: [CometChatOutgoingCallComponent, CometChatOngoingCallComponent, CometChatPreparedCallComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cometchat-call-host.component.html',
  styleUrls: ['./cometchat-call-host.component.css'],
})
export class CometChatCallHostComponent implements OnInit, OnDestroy {
  protected readonly store = inject(CallStoreService);
  private readonly callButtons = inject(CallButtonsService);
  private readonly globalConfig: Partial<GlobalConfig> | null = inject(COMETCHAT_GLOBAL_CONFIG, {
    optional: true,
  });

  private unregister: (() => void) | null = null;
  private endedSubscription: { unsubscribe(): void } | null = null;

  protected readonly screenOptions = this.store.screenOptions;

  /** The prepared session of a ringing-flow call that has been answered, if this is one. */
  protected readonly preparedSession = computed(() =>
    this.store.flow() === 'ringing' ? this.store.session() : null
  );

  protected readonly workflow = computed(() =>
    this.store.isDirectCalling() ? CallWorkflow.directCalling : CallWorkflow.defaultCalling
  );

  protected readonly isAudioOnly = computed(() => {
    const call = this.store.activeCall();
    if (call) return call.getType() === CometChatUIKitConstants.MessageTypes.audio;
    return this.store.isGroupAudioCall();
  });

  protected readonly disableSound = computed(() => {
    const options = this.store.screenOptions();
    if (options.disableSoundForCalls !== undefined) return options.disableSoundForCalls;
    return this.globalConfig?.disableSoundForCalls ?? false;
  });

  protected readonly customSound = computed(() => {
    const options = this.store.screenOptions();
    if (options.customSoundForCalls !== undefined) return options.customSoundForCalls;
    return this.globalConfig?.customSoundForCalls ?? '';
  });

  ngOnInit(): void {
    this.unregister = this.store.registerHost();
    // The button that placed the call may be gone, so the host makes sure its listeners are on.
    this.callButtons.initialize();
    this.endedSubscription = CometChatCallEvents.ccCallEnded.subscribe(() => {
      if (this.store.inProgress() && this.store.showOngoingCall()) this.store.reset();
    });
  }

  ngOnDestroy(): void {
    this.unregister?.();
    this.unregister = null;
    this.endedSubscription?.unsubscribe();
    this.endedSubscription = null;
  }

  protected onCancel(): void {
    void this.callButtons.cancelPlacedCall(this.store.screenOptions().onError);
  }
}
