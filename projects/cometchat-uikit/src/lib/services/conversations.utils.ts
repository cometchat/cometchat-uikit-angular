/**
 * Utility helpers for ConversationsService.
 * Contains error handling, retry logic, conversation update settings checks,
 * and receipt handling helpers.
 */

import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatLogger } from '../utils/CometChatLogger';
import { CometChatUIKit } from '../cometchat-uikit';
import { CometChatUIKitConstants } from '../constants';
import { CometChatUIKitUtility } from '../CometChatUIKitUtility';
import { CometChatLocalize } from '../resources/CometChatLocalize/cometchat-localize';

// ─── Error Helpers ────────────────────────────────────────────────────────────

const RETRY_DELAYS = [1000, 2000, 4000] as const;
const MAX_RETRY_ATTEMPTS = 3;

export function isRecoverableError(error: unknown): boolean {
  if (!error) return false;
  const err = error as Record<string, unknown>;
  const msg = (typeof err['message'] === 'string' ? err['message'] : '').toLowerCase();
  const code = (typeof err['code'] === 'string' ? err['code'] : '') as string;
  const networkKeywords = ['network', 'timeout', 'connection', 'fetch', 'econnrefused', 'enotfound', 'etimedout', 'socket', 'offline'] as const;
  const recoverableCodes = ['ERR_NETWORK', 'ERR_TIMEOUT', 'ERR_CONNECTION_REFUSED', 'ERR_CONNECTION_RESET', 'NETWORK_ERROR', 'TIMEOUT_ERROR'] as const;
  return networkKeywords.some(k => msg.includes(k)) || recoverableCodes.some(c => code === c || msg.includes(c.toLowerCase()));
}

export function getUserFriendlyErrorMessage(error: unknown, context: string): string {
  const t = (key: string) => CometChatLocalize.getLocalizedString(key);
  if (!error) return t('error_unknown');
  const msg = ((error as Record<string, unknown>)['message'] as string || '').toLowerCase();
  if (msg.includes('network') || msg.includes('offline')) return t('error_network_connection');
  if (msg.includes('timeout')) return t('error_request_timeout');
  // Two distinct meanings: "sign in again" vs "you may not do this". Collapsing
  // both onto error_not_authorized changed what the message told the user.
  if (msg.includes('auth') || msg.includes('unauthorized')) return t('error_authentication_failed');
  if (msg.includes('permission') || msg.includes('forbidden')) return t('error_permission_denied');
  if (msg.includes('not found') || msg.includes('404')) return t('error_resource_not_found');
  if (msg.includes('server') || msg.includes('500')) return t('error_server');
  switch (context) {
    case 'fetchConversations': return t('error_load_conversations');
    case 'deleteConversation': return t('error_delete_conversation');
    case 'fetchNextConversations': return t('error_load_more_conversations');
    // The SDK's message is English-only, so it is logged rather than shown —
    // the same policy the composer's upload tray and the sample app follow.
    default: {
      const raw = (error as Record<string, unknown>)['message'];
      if (raw) CometChatLogger.error('ConversationsService', 'Unmapped error:', raw);
      return t('error_generic_retry');
    }
  }
}

export function createEnhancedError(error: unknown, context: string): Error {
  const msg = getUserFriendlyErrorMessage(error, context);
  const enhanced = new Error(msg);
  (enhanced as Error & { originalError: unknown }).originalError = error;
  (enhanced as Error & { context: string }).context = context;
  return enhanced;
}

export async function handleErrorWithRetry(
  error: unknown,
  context: string,
  retryAttempts: Map<string, number>,
  setError: (e: Error) => void,
  retryFn?: () => Promise<void>
): Promise<void> {
  CometChatLogger.error('ConversationsService', `Error in ${context}:`, error);
  const currentAttempt = retryAttempts.get(context) || 0;

  if (isRecoverableError(error) && currentAttempt < MAX_RETRY_ATTEMPTS && retryFn) {
    retryAttempts.set(context, currentAttempt + 1);
    const delay = RETRY_DELAYS[currentAttempt] ?? RETRY_DELAYS[RETRY_DELAYS.length - 1];
    await new Promise(resolve => setTimeout(resolve, delay));
    try {
      await retryFn();
      retryAttempts.delete(context);
      return;
    } catch (retryError) {
      return handleErrorWithRetry(retryError, context, retryAttempts, setError, retryFn);
    }
  }

  retryAttempts.delete(context);
  setError(createEnhancedError(error, context));
  throw createEnhancedError(error, context);
}

// ─── Conversation ID Helpers ──────────────────────────────────────────────────

export function getConversationEntityId(conversation: CometChat.Conversation): string {
  const convWith = conversation.getConversationWith();
  return convWith instanceof CometChat.User ? convWith.getUid() : (convWith as CometChat.Group).getGuid();
}

export function findConversationIndex(conversations: CometChat.Conversation[], entityId: string): number {
  return conversations.findIndex(conv => getConversationEntityId(conv) === entityId);
}

/** When a conversation's last message was sent, in seconds, or 0. */
function lastActivityOf(conversation: CometChat.Conversation): number {
  const message = conversation.getLastMessage?.() as { getSentAt?: () => number } | undefined;
  return typeof message?.getSentAt === 'function' ? message.getSentAt() : 0;
}

/**
 * `conversations` with `conversation` placed by its last message's time, for activity learned
 * late: a call's outcome, fetched a while after the call ended. Unlike a move to the top, it doesn't
 * jump above a chat whose newer message came in meanwhile. A pinned conversation keeps its place
 * (pins are shown first anyway), and pinned chats don't count when placing an unpinned one.
 */
export function placeByLastActivity(
  conversations: CometChat.Conversation[],
  conversation: CometChat.Conversation
): CometChat.Conversation[] {
  const id = getConversationEntityId(conversation);
  const index = findConversationIndex(conversations, id);
  if (conversation.isPinned?.() && index !== -1) {
    const next = [...conversations];
    next[index] = conversation;
    return next;
  }
  const rest = conversations.filter(c => getConversationEntityId(c) !== id);
  const activity = lastActivityOf(conversation);
  const at = rest.findIndex(c => !c.isPinned?.() && lastActivityOf(c) <= activity);
  return at === -1 ? [...rest, conversation] : [...rest.slice(0, at), conversation, ...rest.slice(at)];
}

/**
 * Removes duplicate conversations, keeping the first occurrence of each entity id.
 *
 * Guards against the race between the initial ConversationsRequest fetch and the
 * realtime message/group listeners: a newly-created conversation can be inserted
 * by `CometChatHelper.getConversationFromMessage()` (async) and also arrive in the
 * fetched page, which would otherwise list it twice. Callers order the list so the
 * entry they want to keep (e.g. the most-recent realtime copy at the top) comes
 * first; the later duplicate is dropped — "replace if it exists, never add twice".
 */
export function dedupeConversations(conversations: CometChat.Conversation[]): CometChat.Conversation[] {
  const seen = new Set<string>();
  const result: CometChat.Conversation[] = [];
  for (const conv of conversations) {
    const id = getConversationEntityId(conv);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(conv);
  }
  return result;
}

/**
 * Merge a silent reconnect refresh into the rows already on screen.
 *
 * Ordering follows the server's page: after a reconnect the rows on screen are
 * the stale ones (D1), and a row the page does not carry is kept after it.
 *
 * Which COPY of a conversation survives is a separate question, and the page is
 * not always the right answer. A realtime listener can deliver a message while
 * this fetch is in flight, and that copy is newer than anything the fetch can
 * return; taking the fetched copy regardless dropped the message from the
 * subtitle and put the unread count back to what the server had said. So the
 * copy on screen wins only when its last message is strictly newer, by `sentAt`
 * with the message id breaking a tie.
 */
export function mergeSilentRefresh(
  fetched: CometChat.Conversation[],
  onScreen: CometChat.Conversation[]
): CometChat.Conversation[] {
  if (onScreen.length === 0) return dedupeConversations(fetched);
  const live = new Map<string, CometChat.Conversation>();
  for (const conv of onScreen) {
    const id = getConversationEntityId(conv);
    if (!live.has(id)) live.set(id, conv);
  }
  const resolved = fetched.map(conv => {
    const current = live.get(getConversationEntityId(conv));
    return current && hasNewerLastMessage(current, conv) ? current : conv;
  });
  return dedupeConversations([...resolved, ...onScreen]);
}

/** Whether `a`'s last message is strictly newer than `b`'s. */
function hasNewerLastMessage(a: CometChat.Conversation, b: CometChat.Conversation): boolean {
  const mine = a.getLastMessage?.();
  const theirs = b.getLastMessage?.();
  if (!mine) return false;
  if (!theirs) return true;
  const at = mine.getSentAt?.() ?? 0;
  const bt = theirs.getSentAt?.() ?? 0;
  if (at !== bt) return at > bt;
  return Number(mine.getId?.() ?? 0) > Number(theirs.getId?.() ?? 0);
}

/**
 * Lifts pinned conversations above unpinned ones, keeping the order within each
 * block untouched.
 *
 * The list is otherwise ordered by recency, and every promotion path — a new
 * message, `moveConversationToTop`, `addConversationToTop` — puts the touched
 * conversation at index 0 regardless of pin state. Without this, one message in
 * any unpinned chat pushes the whole pinned block down, which is exactly what
 * pinning is meant to prevent.
 *
 * Applied as a view over the stored list rather than on insert, so no mutation
 * path can forget it and the stored order stays purely recency-based.
 *
 * The partition is STABLE: recency still decides the order among pinned chats
 * and among unpinned ones, so a pinned chat with a new message still rises to
 * the top of its block. An unpinned list is returned unchanged, so the common
 * case allocates nothing and keeps its array identity.
 */
export function orderPinnedFirst(
  conversations: CometChat.Conversation[]
): CometChat.Conversation[] {
  const pinned: CometChat.Conversation[] = [];
  const rest: CometChat.Conversation[] = [];

  for (const conv of conversations) {
    // Presence of `pinnedAt` IS the boolean; `isPinned()` covers a personal pin
    // and an admin-global one alike.
    (conv.isPinned?.() ? pinned : rest).push(conv);
  }

  return pinned.length ? [...pinned, ...rest] : conversations;
}

// ─── Conversation Update Settings ────────────────────────────────────────────

export function isAMessage(message: unknown): message is CometChat.BaseMessage {
  return (
    message instanceof CometChat.TextMessage ||
    message instanceof CometChat.MediaMessage ||
    message instanceof CometChat.CustomMessage ||
    message instanceof CometChat.InteractiveMessage ||
    // Developer card; without this the conversation list ignores
    // cards as a "last message" and never updates/re-sorts on a new card.
    message instanceof CometChat.CardMessage ||
    message instanceof CometChat.Action ||
    message instanceof CometChat.Call ||
    message instanceof CometChat.AIAssistantMessage
  );
}

export function shouldIncrementForCustomMessage(message: CometChat.CustomMessage): boolean {
  try {
    const metadata = message.getMetadata() as Record<string, unknown>;
    return (
      message.willUpdateConversation() ||
      (metadata && metadata.hasOwnProperty('incrementUnreadCount') && !!metadata['incrementUnreadCount']) ||
      (CometChatUIKit.conversationUpdateSettings?.shouldUpdateOnCustomMessages?.() ?? false)
    );
  } catch { return false; }
}

export function shouldLastMessageAndUnreadCountBeUpdated(message: CometChat.BaseMessage): boolean {
  try {
    const settings = CometChatUIKit.conversationUpdateSettings;
    const isCustom = message.getCategory() === CometChatUIKitConstants.MessageCategory.custom;

    if (message.getParentMessageId() && !settings?.shouldUpdateOnMessageReplies?.()) return false;

    if (isCustom) {
      if (message.getParentMessageId() && settings?.shouldUpdateOnMessageReplies?.() && shouldIncrementForCustomMessage(message as CometChat.CustomMessage)) return true;
      return shouldIncrementForCustomMessage(message as CometChat.CustomMessage);
    }

    if (message.getCategory() === CometChatUIKitConstants.MessageCategory.action) {
      if (message.getType() === CometChatUIKitConstants.MessageTypes.groupMember) {
        return settings?.shouldUpdateOnGroupActions?.() ?? true;
      }
      return true;
    }

    if (
      message.getCategory() === CometChatUIKitConstants.MessageCategory.call &&
      (message.getType() === CometChatUIKitConstants.MessageTypes.audio || message.getType() === CometChatUIKitConstants.MessageTypes.video)
    ) {
      return settings?.shouldUpdateOnCallActivities?.() ?? true;
    }

    return true;
  } catch { return true; }
}

// ─── Receipt Handling ─────────────────────────────────────────────────────────

export function applyReceiptToConversations(
  conversations: CometChat.Conversation[],
  receipt: CometChat.MessageReceipt,
  isGroupReceipt: boolean
): { updated: boolean; conversations: CometChat.Conversation[] } {
  const receiptMessageId = parseInt(receipt.getMessageId(), 10);
  const readAt = receipt.getReadAt();
  const deliveredAt = receipt.getDeliveredAt();
  const sender = receipt.getSender();
  const receiverId = receipt.getReceiver();

  if (isNaN(receiptMessageId)) return { updated: false, conversations };

  let updated = false;
  for (let i = 0; i < conversations.length; i++) {
    const conversation = conversations[i];
    const isGroup = conversation.getConversationType() === CometChatUIKitConstants.MessageReceiverType.group;
    if (isGroup !== isGroupReceipt) continue;

    const convWith = conversation.getConversationWith();
    const convId = convWith instanceof CometChat.User ? convWith.getUid() : (convWith as CometChat.Group).getGuid();

    const matches = isGroup ? convId === receiverId : convId === sender?.getUid?.();
    if (!matches) continue;

    const shared = conversation.getLastMessage();
    if (!shared) continue;

    const lastMessageId = shared.getId();
    if (receiptMessageId >= lastMessageId || lastMessageId === 0) {
      // The open chat's message list can hold this same message object. Stamp a copy: stamped in
      // place, the list would find the receipt already applied and never redraw the bubble.
      const lastMessage = CometChatUIKitUtility.clone(shared);
      if (readAt) {
        lastMessage.setReadAt(readAt);
        if (!lastMessage.getDeliveredAt()) lastMessage.setDeliveredAt(readAt);
      } else if (deliveredAt && !lastMessage.getReadAt()) {
        lastMessage.setDeliveredAt(deliveredAt);
      }
      conversation.setLastMessage(lastMessage);
      updated = true;
    }
    break;
  }

  return { updated, conversations };
}

// ─── Typing Indicator Key ─────────────────────────────────────────────────────

export function getTypingIndicatorKey(typingIndicator: CometChat.TypingIndicator): string {
  const receiverType = typingIndicator.getReceiverType();
  return receiverType === 'user'
    ? typingIndicator.getSender().getUid()
    : typingIndicator.getReceiverId();
}
