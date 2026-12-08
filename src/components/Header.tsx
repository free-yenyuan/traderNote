import React, { useSyncExternalStore } from 'react';
import type { SyncStatus, ViewMode } from '../types';
import {
  BookOpen,
  CalendarRange,
  Clock3,
  FolderOpen,
  Home,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { WindowControls } from './WindowControls';
import { LogiNoteLogoMark } from './LogiNoteLogo';
import { CommunityEntry } from './CommunityEntry';
import { getUpdaterState, hasUpdateNotice, subscribeUpdaterState } from '../services/updaterStatus';

interface WorkspaceNavigationProps {
  currentView: ViewMode;
  training?: boolean;
  onSelectView: (view: ViewMode) => void;
  onOpenLearn: () => void;
  onOpenReview: () => void;
  onOpenPrivacy: () => void;
  /** The note tree for workspace views that own a note navigator. */
  noteNavigator?: React.ReactNode;
  /** A note is open; the tree row owns selection instead of a workspace item. */
  noteOpen?: boolean;
}

interface WorkspaceTopbarProps {
  training?: boolean;
  onOpenCommandPalette: () => void;
  syncStatus: SyncStatus;
  onTriggerSync: () => void;
}

interface NavigationItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: (view: ViewMode) => boolean;
  action: () => void;
}

const WORKSPACE_NAV_EXPANDED_KEY = 'loginote_workspace_nav_expanded_v3';

export const WorkspaceNavigation: React.FC<WorkspaceNavigationProps> = ({
  currentView,
  training = false,
  onSelectView,
  onOpenLearn,
  onOpenReview,
  onOpenPrivacy,
  noteNavigator,
  noteOpen = false,
}) => {
  const [isExpanded, setIsExpanded] = React.useState(() => {
    try {
      const stored = window.localStorage.getItem(WORKSPACE_NAV_EXPANDED_KEY);
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });

  const updaterState = useSyncExternalStore(subscribeUpdaterState, getUpdaterState, getUpdaterState);
  const settingsHasUpdate = hasUpdateNotice(updaterState);

  const toggleExpanded = () => {
    setIsExpanded((expanded) => {
      const next = !expanded;
      try {
        window.localStorage.setItem(WORKSPACE_NAV_EXPANDED_KEY, String(next));
      } catch {
        // The navigation still works when browser storage is unavailable.
      }
      return next;
    });
  };

  const groups: { id: string; label: string; items: NavigationItem[] }[] = [
    {
      id: 'workspace',
      label: '工作区',
      items: [
        { id: 'home', label: '首页', icon: Home, active: (view) => view === 'home' || view === 'profile' || view === 'profile-evidence', action: () => onSelectView('home') },
        { id: 'learn', label: training ? '训练' : '学习', icon: BookOpen, active: (view) => view === 'learn', action: onOpenLearn },
        { id: 'review', label: '复习', icon: Clock3, active: (view) => view === 'bubble' || view === 'review', action: onOpenReview },
      ],
    },
    {
      id: 'explore',
      label: '探索',
      items: [
        { id: 'graph', label: '图谱', icon: Network, active: (view) => view === 'graph', action: () => onSelectView('graph') },
        { id: 'plan', label: '计划', icon: CalendarRange, active: (view) => view === 'timeline' || view === 'plan', action: () => onSelectView('timeline') },
        { id: 'documents', label: '资料', icon: FolderOpen, active: (view) => view === 'documents', action: () => onSelectView('documents') },
      ],
    },
  ];

  return (
    <aside className={`workspace-navigation ${isExpanded ? 'is-expanded' : 'is-collapsed'}${noteNavigator ? ' has-notes' : ''}`} aria-label="全局功能导航">
      <div className="workspace-nav-head">
        <button className="workspace-brand app-no-drag" onClick={() => onSelectView('home')} aria-label="返回 TraderNote 首页">
          <span className="workspace-brand-mark" aria-hidden="true"><LogiNoteLogoMark /></span>
          <span className="workspace-brand-copy">
            <span className="workspace-brand-name">TraderNote</span>
            <span className="workspace-brand-sub">{training ? '训练工作台' : '学习工作台'}</span>
          </span>
        </button>
        <button
          type="button"
          className="workspace-nav-toggle app-no-drag"
          onClick={toggleExpanded}
          aria-label={isExpanded ? '收起全局导航' : '展开全局导航'}
          aria-expanded={isExpanded}
          title={isExpanded ? '收起导航' : '展开导航'}
        >
          {isExpanded ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
        </button>
      </div>

      <nav className="workspace-nav-list">
        {groups.map((group) => (
          <div className="workspace-nav-group" key={group.id} role="group" aria-label={group.label}>
            <span className="workspace-nav-group-label" aria-hidden="true">{group.label}</span>
            {group.items.map((item) => {
              const Icon = item.icon;
              const selected = !noteOpen && item.active(currentView);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`workspace-nav-item${selected ? ' is-active' : ''}`}
                  aria-current={selected ? 'page' : undefined}
                  aria-label={item.label}
                  title={item.label}
                  onClick={item.action}
                >
                  <Icon className="workspace-nav-icon" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
        <CommunityEntry />
      </nav>

      {noteNavigator && <div className="workspace-notes">{noteNavigator}</div>}

      <div className="workspace-nav-footer">
        <button type="button" className="workspace-nav-item" onClick={onOpenPrivacy} title="隐私与本地数据" aria-label="隐私与本地数据">
          <ShieldCheck className="workspace-nav-icon" />
          <span>隐私</span>
        </button>
        <button
          type="button"
          className={`workspace-nav-item${!noteOpen && currentView === 'settings' ? ' is-active' : ''}${settingsHasUpdate ? ' has-update' : ''}`}
          onClick={() => onSelectView('settings')}
          aria-current={!noteOpen && currentView === 'settings' ? 'page' : undefined}
          aria-label={settingsHasUpdate ? '设置（有新版本）' : '设置'}
          title={settingsHasUpdate ? '设置：有新版本可更新' : '设置'}
        >
          <Settings className="workspace-nav-icon" />
          <span>设置</span>
        </button>
        <div className="workspace-local-note" aria-label="本地优先，数据留在本机">
          <span className="workspace-local-dot" aria-hidden="true" />
          <span>本地优先 · 数据留在本机</span>
        </div>
      </div>
    </aside>
  );
};

export const WorkspaceTopbar: React.FC<WorkspaceTopbarProps> = ({
  training = false,
  onOpenCommandPalette,
  syncStatus,
  onTriggerSync,
}) => {
  const searchShortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform) ? '⌘K' : 'Ctrl+K';
  const handleTitleBarDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea, .app-no-drag')) return;
    (window as any).electronAPI?.windowControls?.toggleMaximize();
  };

  return (
    <header className="workspace-topbar app-drag-region" onDoubleClick={handleTitleBarDoubleClick}>
      <button
        type="button"
        className="workspace-search app-no-drag"
        onClick={onOpenCommandPalette}
        aria-label="搜索笔记、命令或页面"
        aria-haspopup="dialog"
      >
        <Search aria-hidden="true" />
        <span className="workspace-search-label">搜索笔记、命令或页面…</span>
        <kbd>{searchShortcut}</kbd>
      </button>

      <div className="workspace-topbar-actions">
        <button
          type="button"
          className="workspace-local-status app-no-drag"
          onClick={onTriggerSync}
          aria-label={syncStatus.isSyncing ? '正在整理本地数据' : '本地优先，打开本地数据目录'}
          title={syncStatus.statusText || '打开本地数据目录'}
        >
          <ShieldCheck aria-hidden="true" />
          <span>{syncStatus.isSyncing ? '正在整理本地数据' : `本地优先 · ${training ? '训练数据' : '学习数据'}`}</span>
        </button>
        <WindowControls />
      </div>
    </header>
  );
};
