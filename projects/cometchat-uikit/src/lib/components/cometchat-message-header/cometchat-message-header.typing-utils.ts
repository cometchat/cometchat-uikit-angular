/**
 * Typing indicator utilities for CometChatMessageHeader component.
 *
 * Extracted from cometchat-message-header.component.ts to isolate
 * typing text generation and typing user count logic.
 */

import { CometChat } from '@cometchat/chat-sdk-javascript';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';
import { formatCount, isolateForBidi } from '../../utils/bidi-text';

// ==================== Typing Text ====================

/**
 * Returns the localized typing indicator text for the header subtitle. The header's
 * `getTypingText()` delegates here.
 *
 * For 1-on-1 chats: "Typing..."
 * For group chats with 1 typer: "Alice is typing..."
 * For group chats with 2 typers: "Alice and Bob are typing..."
 * For group chats with 3+ typers: "Alice and 2 others are typing..."
 *
 * Names are isolated (FSI…PDI) when right-to-left text is involved, so a name like "علي (QA)"
 * can't reorder the label around it, and the count is in the UI language's digits ("٢" in
 * Arabic). English text with Latin names reads exactly as before.
 *
 * @param typingUsers - Array of users currently typing
 * @param isGroup - Whether this is a group conversation
 * @param sender - The typing indicator's sender, named when a group's typing list is still empty
 */
export function getTypingText(
  typingUsers: CometChat.User[],
  isGroup: boolean,
  sender?: CometChat.User | null
): string {
  const t = (key: string) => CometChatLocalize.getLocalizedString(key);
  if (!isGroup) return t('message_header_typing');

  const listed = typingUsers.length > 0 ? typingUsers : sender ? [sender] : [];
  if (listed.length === 0) return t('message_header_typing');

  const rawNames = listed.slice(0, 2).map(u => u.getName() || '');
  const labels =
    listed.length === 1
      ? [t('message_header_is_typing')]
      : listed.length === 2
        ? [t('message_header_and'), t('message_header_are_typing')]
        : [t('message_header_and'), t('message_header_others_typing')];
  const name = (i: number) => isolateForBidi(rawNames[i] ?? '', ...rawNames, ...labels);

  if (listed.length === 1) return `${name(0)} ${labels[0]}`;
  if (listed.length === 2) return `${name(0)} ${labels[0]} ${name(1)} ${labels[1]}`;
  return `${name(0)} ${labels[0]} ${formatCount(listed.length - 1)} ${labels[1]}`;
}

/**
 * Returns the number of users currently typing.
 */
export function getTypingUsersCount(typingUsers: CometChat.User[]): number {
  return typingUsers.length;
}

// ==================== Member Count Text ====================

/**
 * Returns the localized member count text for a group header.
 * e.g. "5 Members" or "1 Member"
 */
export function getHeaderMemberCountText(memberCount: number): string {
  if (memberCount <= 0) return '';
  const key = memberCount === 1 ? 'group_member' : 'group_members';
  return `${memberCount} ${CometChatLocalize.getLocalizedString(key)}`;
}

// ==================== User Status ====================

/**
 * Checks whether the user is currently online.
 */
export function isUserOnlineStatus(
  user: CometChat.User | null,
  userStatus: string | null
): boolean {
  if (!user) return false;
  const status = userStatus ?? user.getStatus();
  return status === CometChat.USER_STATUS.ONLINE;
}

/**
 * Returns the last active timestamp for a user (null if online).
 */
export function getUserLastActiveTimestamp(
  user: CometChat.User | null,
  userStatus: string | null
): number | null {
  if (!user) return null;
  const status = userStatus ?? user.getStatus();
  if (status === CometChat.USER_STATUS.ONLINE) return null;
  return user.getLastActiveAt() ?? null;
}
