import { describe, it, expect } from 'vitest';
import { withCallsStorageMode } from './calls-app-settings';

class BuiltSettings {
  constructor(public appId = 'a', public region = 'us') {}
  getAppId() { return this.appId; }
}

describe('withCallsStorageMode', () => {
  it('adds the mode to a copy that keeps the same class', () => {
    const own = new BuiltSettings();
    const result = withCallsStorageMode(own, 'session') as BuiltSettings & { storageMode?: string };
    expect(result).not.toBe(own);
    expect(result).toBeInstanceOf(BuiltSettings);
    expect(result.storageMode).toBe('session');
    expect(result.getAppId()).toBe('a');
    expect((own as { storageMode?: string }).storageMode).toBeUndefined();
  });

  it('keeps a mode the app set', () => {
    const own = { appId: 'a', region: 'us', storageMode: 'local' };
    expect(withCallsStorageMode(own, 'session')).toBe(own);
  });

  it('leaves the settings alone for a mode it does not know', () => {
    const own = { appId: 'a', region: 'us' };
    expect(withCallsStorageMode(own, undefined)).toBe(own);
    expect(withCallsStorageMode(own, 'indexeddb')).toBe(own);
  });

  it('passes through a value that is not an object', () => {
    expect(withCallsStorageMode(null, 'local')).toBeNull();
    expect(withCallsStorageMode(undefined, 'local')).toBeUndefined();
  });
});
