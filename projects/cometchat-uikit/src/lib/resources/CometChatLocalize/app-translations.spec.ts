/**
 * The record of which strings an app supplied, per language. Counts read it to keep an app's own
 * old count word over the kit's new plural forms (localize-count-app-words.spec.ts covers that).
 *
 * The record is module state, so each test uses its own made-up language codes.
 */
import { describe, expect, it } from 'vitest';
import { isAppTranslation, recordAppTranslations } from './app-translations';

describe('app translations record', () => {
  it('records each key per language', () => {
    recordAppTranslations({ 'xa-1': { thread_replies: 'Comments', group_members: 'People' } });
    expect(isAppTranslation('xa-1', 'thread_replies')).toBe(true);
    expect(isAppTranslation('xa-1', 'group_members')).toBe(true);
    expect(isAppTranslation('xa-1', 'thread_reply')).toBe(false);
  });

  it('keeps languages apart', () => {
    recordAppTranslations({ 'xb-1': { thread_replies: 'Comments' } });
    expect(isAppTranslation('xb-1', 'thread_replies')).toBe(true);
    expect(isAppTranslation('xb-2', 'thread_replies')).toBe(false);
  });

  it('adds to what earlier calls recorded', () => {
    recordAppTranslations({ 'xc-1': { thread_replies: 'Comments' } });
    recordAppTranslations({ 'xc-1': { group_members: 'People' } });
    expect(isAppTranslation('xc-1', 'thread_replies')).toBe(true);
    expect(isAppTranslation('xc-1', 'group_members')).toBe(true);
  });

  it('records several languages from one call', () => {
    recordAppTranslations({ 'xd-1': { thread_replies: 'Comments' }, 'xd-2': { thread_replies: 'Kommentare' } });
    expect(isAppTranslation('xd-1', 'thread_replies')).toBe(true);
    expect(isAppTranslation('xd-2', 'thread_replies')).toBe(true);
  });

  it("doesn't count an empty string, and an empty string forgets an earlier value", () => {
    recordAppTranslations({ 'xe-1': { thread_replies: '' } });
    expect(isAppTranslation('xe-1', 'thread_replies')).toBe(false);
    recordAppTranslations({ 'xe-1': { group_members: 'People' } });
    recordAppTranslations({ 'xe-1': { group_members: '' } });
    expect(isAppTranslation('xe-1', 'group_members')).toBe(false);
  });

  it('skips a language given no strings', () => {
    const resources = { 'xf-1': undefined } as unknown as Record<string, Record<string, string>>;
    expect(() => recordAppTranslations(resources)).not.toThrow();
    expect(isAppTranslation('xf-1', 'thread_replies')).toBe(false);
  });

  it('answers false for a language never recorded', () => {
    expect(isAppTranslation('xg-never', 'thread_replies')).toBe(false);
  });
});
