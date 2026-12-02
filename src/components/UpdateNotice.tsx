import React, { useState, useSyncExternalStore } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  getUpdaterState, hasUpdateNotice, skipUpdateVersion, subscribeUpdaterState, updateNoticeVersion,
} from '../services/updaterStatus';
import './UpdateNotice.css';

type UpdateBridge = {
  download?: () => Promise<{ ok: boolean; message?: string }>;
  quitAndInstall?: () => void | Promise<void>;
};

/** Top-of-window update prompt. Checking is automatic, but downloading and
 * installing only happen after the user explicitly chooses them. */
export function UpdateNotice() {
  const state = useSyncExternalStore(subscribeUpdaterState, getUpdaterState, getUpdaterState);
  const version = updateNoticeVersion(state);
  const [installing, setInstalling] = useState(false);
  const [startingDownload, setStartingDownload] = useState(false);
  const [error, setError] = useState('');
  if (!hasUpdateNotice(state) || !version) return null;
  const downloaded = state.state === 'downloaded';
  const downloading = state.state === 'downloading';
  const failed = state.state === 'error';
  const percent = Math.max(0, Math.min(100, Math.round(state.percent || 0)));
  const updater = (window as unknown as { electronAPI?: { updater?: UpdateBridge } }).electronAPI?.updater;
  const install = async () => {
    if (installing || !downloaded) return;
    if (!updater?.quitAndInstall) { setError('当前环境无法安装更新，请重启桌面应用。'); return; }
    setInstalling(true); setError('');
    try { await updater.quitAndInstall(); }
    catch (reason) {
      if (typeof window !== 'undefined') setInstalling(false);
      setError(reason instanceof Error ? reason.message : '重启更新失败，请稍后重试');
    }
  };
  const startDownload = async () => {
    if (startingDownload || !['available', 'error'].includes(state.state)) return;
    if (!updater?.download) { setError('当前环境无法下载更新，请重启桌面应用。'); return; }
    setStartingDownload(true); setError('');
    try {
      const result = await updater.download();
      if (result && !result.ok) setError(result.message || '下载更新失败，请稍后重试');
    } catch (reason) {
      if (typeof window !== 'undefined') setStartingDownload(false);
      setError(reason instanceof Error ? reason.message : '下载更新失败，请稍后重试');
    } finally {
      if (typeof window !== 'undefined') setStartingDownload(false);
    }
  };
  const primaryLabel = installing ? '正在重启…'
    : downloaded ? '安装'
      : downloading ? (percent ? `下载中 ${percent}%` : '下载中…')
        : failed ? '重试下载'
          : startingDownload ? '正在开始下载…' : '下载更新';
  const primaryDisabled = installing || (!downloaded && (!updater?.download
    || (!['available', 'error'].includes(state.state)) || startingDownload));
  return <section className="update-notice" role="status" aria-live="polite" aria-label="软件更新">
    <span className="update-notice-icon" aria-hidden="true"><RefreshCw /></span>
    <span className="update-notice-copy">
      <strong>{downloaded ? `新版本 v${version} 已准备好` : failed ? `新版本 v${version} 更新失败` : `发现新版本 v${version}`}</strong>
      <small>{downloaded ? '重启后生效，无需重新安装。'
        : downloading ? `正在下载${percent ? `（${percent}%）` : ''}…`
          : failed ? '下载未完成，可重试或稍后再试。'
            : '是否下载由你决定；下载后可选择安装。'}</small>
      {error && <em role="alert">{error}</em>}
    </span>
    <span className="update-notice-actions">
      <button type="button" className="is-primary" disabled={primaryDisabled}
        onClick={() => void (downloaded ? install() : startDownload())}>
        <Download aria-hidden="true" />{primaryLabel}
      </button>
      <button type="button" onClick={() => skipUpdateVersion(version)}>当前版本不再提示</button>
    </span>
  </section>;
}
