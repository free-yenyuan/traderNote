export type UpdaterStateName = 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error';
export type UpdaterState = { state: UpdaterStateName; version?: string; percent?: number; message?: string };

const SKIP_VERSION_KEY = 'tradernote:skip-update-version';
const listeners = new Set<() => void>();
let status: UpdaterState = { state: 'idle' };
let initialized = false;
let dispose: (() => void) | undefined;

function notify() { listeners.forEach(listener => listener()); }

function apply(payload: unknown) {
  if (!payload || typeof payload !== 'object') return;
  const value = payload as UpdaterState;
  if (!['idle', 'checking', 'available', 'downloading', 'downloaded', 'up-to-date', 'error'].includes(value.state)) return;
  // download-progress and failure events do not repeat the version. Keep the
  // one from update-available so the red dot and top notice stay visible.
  status = (value.state === 'downloading' || value.state === 'error') && !value.version
    ? { ...value, version: status.version } : value;
  notify();
}

function initialize() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  const updater = (window as unknown as { electronAPI?: { updater?: {
    getStatus?: () => Promise<unknown>;
    onStatus?: (callback: (payload: unknown) => void) => () => void;
  } } }).electronAPI?.updater;
  if (!updater) return;
  void updater.getStatus?.().then(apply).catch(() => {});
  dispose = updater.onStatus?.(apply);
}

export function subscribeUpdaterState(listener: () => void) {
  initialize();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getUpdaterState(): UpdaterState {
  return status;
}

export function skippedUpdateVersion(): string {
  try { return localStorage.getItem(SKIP_VERSION_KEY) || ''; } catch { return ''; }
}

export function skipUpdateVersion(version: string | undefined) {
  if (!version) return;
  try { localStorage.setItem(SKIP_VERSION_KEY, version); } catch { /* Private/quota mode: hide for this session. */ }
  // A new snapshot object makes useSyncExternalStore subscribers re-render
  // even though the updater state itself did not change.
  status = { ...status };
  notify();
}

export function updateNoticeVersion(value: UpdaterState = status): string {
  if (!['available', 'downloading', 'downloaded', 'error'].includes(value.state) || !value.version) return '';
  return value.version === skippedUpdateVersion() ? '' : value.version;
}

export function hasUpdateNotice(value: UpdaterState = status): boolean {
  return Boolean(updateNoticeVersion(value));
}
