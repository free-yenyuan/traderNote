import React, { useState, useSyncExternalStore } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  getUpdaterState, hasUpdateNotice, skipUpdateVersion, subscribeUpdaterState, updateNoticeVersion,
} from '../services/updaterStatus';
import './UpdateNotice.css';

/** Top-of-window update prompt. The update file is downloaded by the main
 * process; this only explains the restart and records a per-version skip. */
export function UpdateNotice() {
  const state = useSyncExternalStore(subscribeUpdaterState, getUpdaterState, getUpdaterState);
  const version = updateNoticeVersion(state);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState('');
  if (!hasUpdateNotice(state) || !version) return null;
  const downloaded = state.state === 'downloaded';
  const percent = Math.max(0, Math.min(100, Math.round(state.percent || 0)));
  const install = async () => {
    if (installing || !downloaded) return;
    const updater = (window as unknown as { electronAPI?: { updater?: { quitAndInstall?: () => void | Promise<void> } } }).electronAPI?.updater;
    if (!updater?.quitAndInstall) { setError('当前环境无法安装更新，请重启桌面应用。'); return; }
    setInstalling(true); setError('');
    try { await updater.quitAndInstall(); }
    catch (reason) {
      if (typeof window !== 'undefined') setInstalling(false);
      setError(reason instanceof Error ? reason.message : '重启更新失败，请稍后重试');
    }
  };
  return <section className="update-notice" role="status" aria-live="polite" aria-label="软件更新">
    <span className="update-notice-icon" aria-hidden="true"><RefreshCw /></span>
    <span className="update-notice-copy">
      <strong>{downloaded ? `新版本 v${version} 已准备好` : `发现新版本 v${version}`}</strong>
      <small>{downloaded ? '重启后自动生效，无需重新安装。' : `正在后台下载${percent ? `（${percent}%）` : ''}…`}</small>
      {error && <em role="alert">{error}</em>}
    </span>
    <span className="update-notice-actions">
      <button type="button" className="is-primary" disabled={!downloaded || installing} onClick={() => void install()}>
        <Download aria-hidden="true" />{installing ? '正在重启…' : downloaded ? '安装' : percent ? `下载中 ${percent}%` : '准备中'}
      </button>
      <button type="button" onClick={() => skipUpdateVersion(version)}>当前版本不再提示</button>
    </span>
  </section>;
}
