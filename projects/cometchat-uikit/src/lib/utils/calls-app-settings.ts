/**
 * Give the Calls SDK the storage the Chat SDK keeps its user in.
 *
 * The Calls SDK (5.1 and later) reads the Chat SDK's stored user on demand, from sessionStorage when
 * it finds the Chat SDK's session marker there and from localStorage otherwise. Telling it the
 * kit's storage mode removes the guess: it matters when an app switches modes in one tab, or calls
 * the Calls SDK before `CometChat.init()` in session mode. Older builds ignore the extra field.
 *
 * The app's own settings are left alone: a `storageMode` it set wins, and the object it passed is
 * copied rather than changed.
 */
export function withCallsStorageMode<T>(callAppSettings: T, storageMode: unknown): T {
  if (!callAppSettings || typeof callAppSettings !== 'object') return callAppSettings;
  const mode = storageMode === 'local' || storageMode === 'session' ? storageMode : null;
  if (!mode) return callAppSettings;
  if ((callAppSettings as { storageMode?: unknown }).storageMode) return callAppSettings;
  const copy = Object.assign(Object.create(Object.getPrototypeOf(callAppSettings)), callAppSettings);
  copy.storageMode = mode;
  return copy as T;
}
