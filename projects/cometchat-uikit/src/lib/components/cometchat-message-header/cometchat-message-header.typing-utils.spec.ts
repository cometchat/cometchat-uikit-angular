/**
 * The header's typing text with the real strings: English reads exactly as it did before RTL,
 * and Arabic gets isolated names and Arabic-Indic digits.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { CometChat } from '@cometchat/chat-sdk-javascript';
import {
  getHeaderMemberCountText,
  getTypingText,
  getTypingUsersCount,
  getUserLastActiveTimestamp,
  isUserOnlineStatus,
} from './cometchat-message-header.typing-utils';
import { CometChatLocalize } from '../../resources/CometChatLocalize/cometchat-localize';

const user = (name: string) => ({ getName: () => name }) as unknown as CometChat.User;
const users = (...names: string[]) => names.map(user);

describe('message header typing text', () => {
  afterEach(() => CometChatLocalize.setCurrentLanguage('en-US'));

  it('reads in English exactly as before', () => {
    CometChatLocalize.setCurrentLanguage('en-US');
    expect(getTypingText(users('Alice'), false)).toBe('Typing...');
    expect(getTypingText([], true)).toBe('Typing...');
    expect(getTypingText([], true, user('Alice'))).toBe('Alice is typing...');
    expect(getTypingText(users('Alice'), true)).toBe('Alice is typing...');
    expect(getTypingText(users('Alice', 'Bob'), true)).toBe('Alice and Bob are typing...');
    expect(getTypingText(users('Alice', 'Bob', 'Cara'), true)).toBe('Alice and 2 others are typing...');
  });

  it('isolates names and writes the count in Arabic-Indic digits in Arabic', () => {
    CometChatLocalize.setCurrentLanguage('ar');
    const text = getTypingText(users('John (QA)', 'Bob', 'Cara', 'Dan'), true);
    expect(text).toBe('⁨John (QA)⁩ و ٣ آخرون يكتبون…');
  });
});

describe('message header typing-utils helpers', () => {
  const person = (status: string, lastActiveAt?: number) =>
    ({ getStatus: () => status, getLastActiveAt: () => lastActiveAt }) as unknown as CometChat.User;

  it('counts typists and writes the member count', () => {
    expect(getTypingUsersCount(users('A', 'B'))).toBe(2);
    expect(getHeaderMemberCountText(0)).toBe('');
    expect(getHeaderMemberCountText(1)).toBe(`1 ${CometChatLocalize.getLocalizedString('group_member')}`);
    expect(getHeaderMemberCountText(5)).toBe(`5 ${CometChatLocalize.getLocalizedString('group_members')}`);
  });

  it('reads the online status and the last active time', () => {
    expect(isUserOnlineStatus(null, null)).toBe(false);
    expect(isUserOnlineStatus(person('online'), null)).toBe(true);
    expect(isUserOnlineStatus(person('online'), 'offline')).toBe(false);
    expect(getUserLastActiveTimestamp(null, null)).toBeNull();
    expect(getUserLastActiveTimestamp(person('online', 5), null)).toBeNull();
    expect(getUserLastActiveTimestamp(person('offline', 5), null)).toBe(5);
    expect(getUserLastActiveTimestamp(person('offline'), null)).toBeNull();
  });
});
