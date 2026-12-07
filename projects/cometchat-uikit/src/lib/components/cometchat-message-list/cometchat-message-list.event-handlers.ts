/**
 * Extracted event subscription logic for CometChatMessageListComponent.
 * Called from the component via delegation.
 */
import {DestroyRef, ChangeDetectorRef} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {CometChat} from '@cometchat/chat-sdk-javascript';
import {CometChatMessageEvents, IMessages} from '../../events/CometChatMessageEvents';
import {CometChatGroupEvents, IGroupLeft, IGroupMemberAdded, IGroupMemberKickedBanned, IGroupMemberScopeChanged, IOwnershipChanged} from '../../events/CometChatGroupEvents';
import {CometChatCallEvents} from '../../events/CometChatCallEvents';
import {CometChatUIEvents, IDialog, IShowOngoingCall} from '../../events/CometChatUIEvents';
import {MessageStatus} from '../../Enums/Enums';
import {CometChatUIKitConstants} from '../../constants';
import {CometChatLocalize} from '../../resources/CometChatLocalize/cometchat-localize';
import {MessageListService} from '../../services/message-list.service';
import {fetchAfterCallEnd, isCallOutcome, onRingingCallEnded} from '../../services/ringing-call-end';
import {isOfflineOn} from '../../utils/offline/offline-gate';
import {fetchAfterNewestOffline, upsertOffline, type OfflineListContext} from '../../services/message-list.offline';

export interface MessageEventContext {
  destroyRef: DestroyRef;
  cdr: ChangeDetectorRef;
  parentMessageId: number | null;
  user: CometChat.User | null | undefined;
  group: CometChat.Group | null | undefined;
  messageListService: MessageListService;
  isMessageForCurrentConversation(msg: CometChat.BaseMessage): boolean;
  scrollToBottom(smooth: boolean): void;
  showInlineToast(msg: string, type?: any, duration?: number): void;
  subscribeToGroupEvents(): void;
  subscribeToCallEvents(): void;
  subscribeToUIDialogEvents(): void;
}

export function subscribeToMessageEventsImpl(ctx: MessageEventContext): void {
  CometChatMessageEvents.ccMessageSent.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe(data => {
    if (data.status === MessageStatus.inprogress) {
      const messageParentId = data.message.getParentMessageId();
      if (ctx.parentMessageId) {
        if (messageParentId !== ctx.parentMessageId) { return; }
      } else {
        if (messageParentId) { return; }
      }
      requestAnimationFrame(() => { ctx.scrollToBottom(false); });
    }
  });
  CometChatMessageEvents.ccMessageDeleted.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((message: CometChat.BaseMessage) => {
    const messageId = message.getId();
    if (messageId) {
      const existing = ctx.messageListService.getMessageById(messageId);
      if (existing && !existing.getDeletedAt()) { ctx.messageListService.deleteMessage(messageId); }
      ctx.cdr.markForCheck();
    }
  });
  CometChatMessageEvents.ccMessageTranslated.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IMessages) => {
    if (data.status === MessageStatus.success && data.message) {
      if (ctx.isMessageForCurrentConversation(data.message)) { ctx.messageListService.updateMessageById(data.message.getId(), data.message); ctx.cdr.markForCheck(); }
    }
  });
  CometChatMessageEvents.ccMessageEdited.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IMessages) => {
    if (ctx.parentMessageId) { if (data.parentMessageId !== ctx.parentMessageId) return; } else { if (data.parentMessageId) return; }
    if (data.status === MessageStatus.success) { ctx.showInlineToast(CometChatLocalize.getLocalizedString('message_list_message_edited')); } else if (data.status === MessageStatus.error) { ctx.showInlineToast(CometChatLocalize.getLocalizedString('message_edit_error'), undefined, 3000); }
  });
  CometChatMessageEvents.ccMessageRead.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((message: CometChat.BaseMessage) => {
    if (ctx.user && message.getReceiverType() === CometChatUIKitConstants.MessageReceiverType.user) {
      if (message.getParentMessageId() && !ctx.parentMessageId) { return; }
    }
  });
  ctx.subscribeToGroupEvents();
  ctx.subscribeToCallEvents();
  ctx.subscribeToUIDialogEvents();
}

export interface GroupEventContext {
  destroyRef: DestroyRef;
  cdr: ChangeDetectorRef;
  parentMessageId: number | null;
  group: CometChat.Group | null | undefined;
  /** When set, a group event updates the group but adds no action row. */
  hideGroupActionMessages?: boolean;
  messageListService: MessageListService;
  scrollToBottom(smooth: boolean): void;
  /** Updates the list's group in place; it must not reset the list. */
  setGroup(group: CometChat.Group): void;
}

/** Add group action rows to the main list, unless the list hides group actions. */
function addGroupActions(ctx: GroupEventContext, messages: CometChat.BaseMessage[]): void {
  if (ctx.parentMessageId || ctx.hideGroupActionMessages) return;
  messages.forEach(message => ctx.messageListService.addMessage(message));
  ctx.scrollToBottom(false);
}

export function subscribeToGroupEventsImpl(ctx: GroupEventContext): void {
  CometChatGroupEvents.ccOwnershipChanged.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IOwnershipChanged) => {
    if (ctx.group && data.group.getGuid() === ctx.group.getGuid()) { ctx.setGroup(data.group); ctx.cdr.markForCheck(); }
  });
  CometChatGroupEvents.ccGroupMemberScopeChanged.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IGroupMemberScopeChanged) => {
    if (ctx.group && data.group.getGuid() === ctx.group.getGuid()) {
      ctx.setGroup(data.group);
      addGroupActions(ctx, [data.message]);
      ctx.cdr.markForCheck();
    }
  });
  CometChatGroupEvents.ccGroupMemberAdded.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IGroupMemberAdded) => {
    if (ctx.group && data.userAddedIn.getGuid() === ctx.group.getGuid()) {
      ctx.setGroup(data.userAddedIn);
      addGroupActions(ctx, data.messages);
      ctx.cdr.markForCheck();
    }
  });
  CometChatGroupEvents.ccGroupMemberBanned.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IGroupMemberKickedBanned) => {
    if (ctx.group && data.kickedFrom.getGuid() === ctx.group.getGuid()) {
      ctx.setGroup(data.kickedFrom);
      addGroupActions(ctx, [data.message]);
      ctx.cdr.markForCheck();
    }
  });
  CometChatGroupEvents.ccGroupMemberKicked.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IGroupMemberKickedBanned) => {
    if (ctx.group && data.kickedFrom.getGuid() === ctx.group.getGuid()) {
      ctx.setGroup(data.kickedFrom);
      addGroupActions(ctx, [data.message]);
      ctx.cdr.markForCheck();
    }
  });
  CometChatGroupEvents.ccGroupLeft.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IGroupLeft) => {
    if (ctx.group && data.leftGroup.getGuid() === ctx.group.getGuid()) {
      addGroupActions(ctx, [data.message]);
      ctx.cdr.markForCheck();
    }
  });
}

export interface CallEventContext {
  destroyRef: DestroyRef;
  cdr: ChangeDetectorRef;
  parentMessageId: number | null;
  messageListService: MessageListService;
  /** Whether older messages are shown, so the newest are not loaded yet (they load on scrolling down). */
  hasMoreNext?: () => boolean;
  isCallForCurrentConversation(call: CometChat.Call): boolean;
  scrollToBottom(smooth: boolean): void;
  showCallScreen: { set(v: boolean): void };
  ongoingCallView: { set(v: any): void };
}

/** A call's message goes in like a live message: with offline on, into its sorted place, above unsent ones. */
function addCallMessage(ctx: CallEventContext, call: CometChat.Call): void {
  if (isOfflineOn()) upsertOffline(offlineList(ctx), [call]);
  else ctx.messageListService.addMessage(call);
}

/** The list service as the offline code sees it. */
function offlineList(ctx: CallEventContext): OfflineListContext {
  return ctx.messageListService as unknown as OfflineListContext;
}

/**
 * Read the messages after the newest one shown. With offline on, the reconnect path fetches nothing
 * (the SDK's sweep covers a reconnect, and after a call nothing reconnects), so the offline code reads.
 */
function readNewerMessages(ctx: CallEventContext): Promise<unknown> {
  if (isOfflineOn()) return fetchAfterNewestOffline(offlineList(ctx));
  return ctx.messageListService.handleReconnection();
}

export function subscribeToCallEventsImpl(ctx: CallEventContext): void {
  CometChatCallEvents.ccCallEnded.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((call: CometChat.Call) => {
    ctx.showCallScreen.set(false);
    ctx.ongoingCallView.set(null);
    if (call && !ctx.parentMessageId) {
      if (ctx.isCallForCurrentConversation(call)) { addCallMessage(ctx, call); ctx.scrollToBottom(false); ctx.cdr.markForCheck(); }
    }
  });
  CometChatCallEvents.ccCallRejected.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((call: CometChat.Call) => {
    if (call && !ctx.parentMessageId) {
      if (ctx.isCallForCurrentConversation(call)) { addCallMessage(ctx, call); ctx.scrollToBottom(false); ctx.cdr.markForCheck(); }
    }
  });
  CometChatCallEvents.ccOutgoingCall.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((call: CometChat.Call) => {
    if (call && !ctx.parentMessageId) {
      if (ctx.isCallForCurrentConversation(call)) { addCallMessage(ctx, call); ctx.scrollToBottom(false); ctx.cdr.markForCheck(); }
    }
  });
  CometChatCallEvents.ccCallAccepted.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((call: CometChat.Call) => {
    if (call && !ctx.parentMessageId) {
      if (ctx.isCallForCurrentConversation(call)) { addCallMessage(ctx, call); ctx.scrollToBottom(false); ctx.cdr.markForCheck(); }
    }
  });
  subscribeToRingingCallEndImpl(ctx);
}

/**
 * A ringing-flow call in this chat ended: its later call messages reach no tab, so fetch the messages
 * after the last one shown until the call's outcome is there.
 */
function subscribeToRingingCallEndImpl(ctx: CallEventContext): void {
  const stops: (() => void)[] = [];
  const unsubscribe = onRingingCallEnded((call: CometChat.Call) => {
    if (ctx.parentMessageId || !ctx.isCallForCurrentConversation(call)) return;
    const sessionId = call.getSessionId();
    stops.push(fetchAfterCallEnd(async () => {
      // Only when the newest messages are shown: otherwise they load on scrolling down.
      if (ctx.hasMoreNext?.()) return true;
      await readNewerMessages(ctx);
      ctx.cdr.markForCheck();
      return ctx.messageListService.messages().some(message => isCallOutcome(message, sessionId));
    }));
  });
  ctx.destroyRef.onDestroy(() => {
    unsubscribe();
    stops.forEach(stop => stop());
  });
}

export interface UIDialogEventContext {
  destroyRef: DestroyRef;
  cdr: ChangeDetectorRef;
  parentMessageId: number | null;
  imageModerationDialogContent: { set(v: any): void };
  showImageModerationDialog: { set(v: boolean): void };
  showCallScreen: { set(v: boolean): void };
  ongoingCallView: { set(v: any): void };
}

export function subscribeToUIDialogEventsImpl(ctx: UIDialogEventContext): void {
  CometChatUIEvents.ccShowDialog.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IDialog) => {
    ctx.imageModerationDialogContent.set(data.child);
    ctx.showImageModerationDialog.set(true);
    ctx.cdr.markForCheck();
  });
  CometChatUIEvents.ccHideDialog.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe(() => {
    ctx.imageModerationDialogContent.set(null);
    ctx.showImageModerationDialog.set(false);
    ctx.cdr.markForCheck();
  });
  CometChatUIEvents.ccShowOngoingCall.pipe(takeUntilDestroyed(ctx.destroyRef)).subscribe((data: IShowOngoingCall) => {
    const shouldShow = !!data.child;
    const isMatch = data.message
      ? (data.message.getParentMessageId() && ctx.parentMessageId && data.message.getParentMessageId() === ctx.parentMessageId) ||
        (!ctx.parentMessageId && !data.message?.getParentMessageId())
      : true;
    if (isMatch) {
      ctx.showCallScreen.set(shouldShow);
      ctx.ongoingCallView.set(data.child);
      ctx.cdr.markForCheck();
    }
  });
}
